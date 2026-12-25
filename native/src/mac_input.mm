/**
 * Native macOS input + accessibility addon for Nous "computer use".
 *
 * Two responsibilities, both via first-party macOS APIs (no robotjs/koffi):
 *
 *  1. Perception — walk the Accessibility (AXUIElement) tree of the frontmost
 *     app + Control Center (menu-bar items live there) and return a JSON
 *     snapshot of every interactable element with absolute screen coordinates.
 *
 *  2. Action — synthesize mouse/keyboard input with CGEvent so Claude can
 *     move, click, type, and press keys exactly as a human would.
 *
 * Coordinate space throughout is "global display points, top-left origin" —
 * the space CGEvent, CGWarpMouseCursorPosition, and AXPosition all share, so
 * snapshot coordinates feed straight back into the action calls.
 *
 * Only the Accessibility permission is required; it gates both AX reads and
 * synthetic event posting.
 */
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CoreGraphics/CoreGraphics.h>
#import <napi.h>

// ── AX attribute helpers ─────────────────────────────────────────────
//
// Attribute reads are one IPC round-trip each, and big web pages have tens of
// thousands of nodes. All per-node reads therefore go through ONE batched
// AXUIElementCopyMultipleAttributeValues call (~8x fewer round-trips), and the
// coercion helpers below operate on the already-fetched CFTypeRefs.

// A batched read returns kCFNull / AXError markers for attributes an element
// doesn't have — treat those as "no value".
static BOOL axIsMissing(CFTypeRef v) {
  if (!v || v == kCFNull) return YES;
  return CFGetTypeID(v) == AXValueGetTypeID() &&
         AXValueGetType((AXValueRef)v) == kAXValueTypeAXError;
}

static NSString *stringFromAX(CFTypeRef val) {
  if (axIsMissing(val)) return nil;
  CFTypeID t = CFGetTypeID(val);
  if (t == CFStringGetTypeID()) return [(__bridge NSString *)val copy];
  if (t == CFNumberGetTypeID()) return [(__bridge NSNumber *)val stringValue];
  if (t == CFBooleanGetTypeID()) return CFBooleanGetValue((CFBooleanRef)val) ? @"true" : @"false";
  if (t == CFURLGetTypeID()) return [(__bridge NSURL *)val absoluteString];
  return nil;
}

static BOOL boolFromAX(CFTypeRef val, BOOL fallback) {
  if (axIsMissing(val)) return fallback;
  if (CFGetTypeID(val) == CFBooleanGetTypeID()) return CFBooleanGetValue((CFBooleanRef)val);
  return fallback;
}

static BOOL pointFromAX(CFTypeRef val, CGPoint *out) {
  if (axIsMissing(val)) return NO;
  if (CFGetTypeID(val) == AXValueGetTypeID() &&
      AXValueGetType((AXValueRef)val) == kAXValueTypeCGPoint)
    return AXValueGetValue((AXValueRef)val, kAXValueTypeCGPoint, out);
  return NO;
}

static BOOL sizeFromAX(CFTypeRef val, CGSize *out) {
  if (axIsMissing(val)) return NO;
  if (CFGetTypeID(val) == AXValueGetTypeID() &&
      AXValueGetType((AXValueRef)val) == kAXValueTypeCGSize)
    return AXValueGetValue((AXValueRef)val, kAXValueTypeCGSize, out);
  return NO;
}

// One-off (non-batched) read for the handful of top-level lookups (window
// title, web-area URL).
static NSString *axCopyString(AXUIElementRef el, CFStringRef attr) {
  CFTypeRef val = NULL;
  if (AXUIElementCopyAttributeValue(el, attr, &val) != kAXErrorSuccess || !val) return nil;
  NSString *out = stringFromAX(val);
  CFRelease(val);
  return out;
}

// Non-zero while a caller asked for full text (captureUI's 3rd argument):
// overrides every per-attribute cap so long labels can be read in full.
static NSUInteger gMaxText = 0;

// Set while a caller searches a whole document (captureUI's 4th argument):
// keeps labelled elements that are scrolled out of view, marked "off".
static BOOL gOffscreen = NO;

// Set while scrollToElement looks for one element of an earlier capture.
static NSString *gRevealKey = nil;
static BOOL gRevealed = NO;

static NSString *trimmed(NSString *s, NSUInteger maxLen) {
  if (!s) return nil;
  if (gMaxText) maxLen = gMaxText;
  NSString *flat = [[s componentsSeparatedByCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]]
      componentsJoinedByString:@" "];
  flat = [flat stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceCharacterSet]];
  if (flat.length == 0) return nil;
  if (flat.length > maxLen) flat = [[flat substringToIndex:maxLen] stringByAppendingString:@"…"];
  return flat;
}

static BOOL isInteractableRole(NSString *role, NSString *subrole) {
  static NSSet *roles = nil;
  if (!roles) {
    roles = [NSSet setWithObjects:@"AXButton", @"AXMenuButton", @"AXMenuItem", @"AXMenuBarItem",
                                  @"AXTextField", @"AXTextArea", @"AXComboBox", @"AXCheckBox",
                                  @"AXRadioButton", @"AXPopUpButton", @"AXLink", @"AXSlider",
                                  @"AXTabGroup", @"AXTab", @"AXSearchField", @"AXToggle",
                                  @"AXDisclosureTriangle", @"AXIncrementor", @"AXStepper",
                                  @"AXSwitch", @"AXSegmentedControl", nil];
  }
  if (role && [roles containsObject:role]) return YES;
  if (subrole && ([subrole isEqualToString:@"AXSearchField"] ||
                  [subrole isEqualToString:@"AXToggle"] ||
                  [subrole isEqualToString:@"AXTextField"]))
    return YES;
  return NO;
}

// Index layout of the single batched attribute fetch per node.
enum {
  A_ROLE, A_SUBROLE, A_TITLE, A_DESC, A_VALUE, A_ROLEDESC,
  A_POS, A_SIZE, A_PLACEHOLDER, A_ENABLED, A_FOCUSED, A_SELECTED, A_CHILDREN,
  A_COUNT
};

typedef struct {
  int visited;
  int visitCap;
} WalkBudget;

// Background document windows of the app being walked. Their contents are
// not on top, and a second browser window would otherwise fill the element
// budget with a page the user isn't looking at.
static CFMutableArrayRef gSkipWindows = NULL;

// Recursive walk: appends interactable / labelled elements (with geometry) to
// `out`. Bounded by element cap, depth, and a shared node-visit ceiling.
// `seen` dedupes elements reached via more than one path (e.g. AXChildren and
// the explicit menu-bar attribute both surface the menu items).
// When `deferWebAreas` is non-nil, AXWebArea subtrees are NOT walked inline —
// they're collected so the caller can walk page content with its own (larger)
// element budget after the app chrome. Otherwise a busy toolbar + menu bar
// would eat the whole cap before a single page link makes it in.
static void walkAX(AXUIElementRef el, NSMutableArray *out, NSMutableSet *seen, int depth,
                   int maxDepth, int maxElements, WalkBudget *budget, CGRect screen,
                   NSMutableArray *deferWebAreas) {
  if (!el || depth > maxDepth) return;
  if ((int)out.count >= maxElements || gRevealed) return;
  if (budget->visited >= budget->visitCap) return;
  if (gSkipWindows && CFArrayContainsValue(gSkipWindows, CFRangeMake(0, CFArrayGetCount(gSkipWindows)), el))
    return;
  budget->visited++;

  static CFArrayRef attrNames = NULL;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    const void *names[A_COUNT] = {
      kAXRoleAttribute, kAXSubroleAttribute, kAXTitleAttribute,
      kAXDescriptionAttribute, kAXValueAttribute, kAXRoleDescriptionAttribute,
      kAXPositionAttribute, kAXSizeAttribute, CFSTR("AXPlaceholderValue"),
      kAXEnabledAttribute, kAXFocusedAttribute, CFSTR("AXSelected"), kAXChildrenAttribute
    };
    attrNames = CFArrayCreate(NULL, names, A_COUNT, &kCFTypeArrayCallBacks);
  });

  CFArrayRef vals = NULL;
  if (AXUIElementCopyMultipleAttributeValues(el, attrNames, 0, &vals) != kAXErrorSuccess || !vals)
    return;
#define AXV(i) (CFArrayGetCount(vals) > (i) ? CFArrayGetValueAtIndex(vals, (i)) : NULL)

  NSString *role = stringFromAX(AXV(A_ROLE));

  if (deferWebAreas && [role isEqualToString:@"AXWebArea"]) {
    if (![deferWebAreas containsObject:(__bridge id)el]) [deferWebAreas addObject:(__bridge id)el];
    CFRelease(vals);
    return;
  }

  NSString *subrole = stringFromAX(AXV(A_SUBROLE));
  NSString *title = trimmed(stringFromAX(AXV(A_TITLE)), 100);
  NSString *desc = trimmed(stringFromAX(AXV(A_DESC)), 100);
  NSString *value = trimmed(stringFromAX(AXV(A_VALUE)), 160);
  NSString *roleDesc = trimmed(stringFromAX(AXV(A_ROLEDESC)), 60);
  NSString *placeholder = trimmed(stringFromAX(AXV(A_PLACEHOLDER)), 80);

  CGPoint pos;
  CGSize sz;
  BOOL located = pointFromAX(AXV(A_POS), &pos) && sizeFromAX(AXV(A_SIZE), &sz);
  BOOL hasGeom = located && sz.width > 1 && sz.height > 1;

  // Prefer real content (title → description → value); fall back to the
  // generic role description ("button", "text") only when nothing else exists.
  NSString *name = title ?: desc ?: value;
  BOOL hasText = (name != nil) || (placeholder != nil);
  BOOL interactable = isInteractableRole(role, subrole);

  // On-screen check keeps offscreen / zero-area cruft out of the snapshot.
  // `screen` is narrowed by every scroll area on the way down: AX keeps
  // reporting a position for what is scrolled out of a window, and clicking
  // there would hit whatever app is behind it.
  CGRect frame = located ? CGRectMake(pos.x, pos.y, sz.width, sz.height) : CGRectNull;
  CGRect visible = CGRectIntersection(screen, frame);
  BOOL onScreen = hasGeom && !CGRectIsNull(visible) && visible.size.width > 1 && visible.size.height > 1;
  if (onScreen) frame = visible;
  if (hasGeom && [role isEqualToString:@"AXScrollArea"]) screen = visible;

  // Chromium clips what is scrolled away to nothing instead of reporting where
  // it is, so a whole-document capture can't ask for a real size.
  if ((onScreen || (gOffscreen && located && hasText)) && (interactable || hasText)) {
    long cx = llround(CGRectGetMidX(frame));
    long cy = llround(CGRectGetMidY(frame));
    NSString *key = [NSString stringWithFormat:@"%@|%@|%ld|%ld", role ?: @"", name ?: value ?: @"", cx, cy];
    if (gRevealKey && [key isEqualToString:gRevealKey]) {
      gRevealed = AXUIElementPerformAction(el, CFSTR("AXScrollToVisible")) == kAXErrorSuccess;
      CFRelease(vals);
      return;
    }
    if (![seen containsObject:key]) {
      [seen addObject:key];
      NSMutableDictionary *d = [NSMutableDictionary dictionary];
      if (!onScreen) d[@"off"] = @YES;
      if (role) d[@"role"] = role;
      if (subrole) d[@"subrole"] = subrole;
      NSString *displayName = name ?: roleDesc;
      if (displayName) d[@"name"] = displayName;
      if (value && ![value isEqualToString:(displayName ?: @"")]) d[@"value"] = value;
      if (placeholder) d[@"placeholder"] = placeholder;
      // Click point = center of the visible part, ready for click().
      d[@"cx"] = @((int)cx);
      d[@"cy"] = @((int)cy);
      d[@"w"] = @((int)llround(frame.size.width));
      d[@"h"] = @((int)llround(frame.size.height));
      if (!boolFromAX(AXV(A_ENABLED), YES)) d[@"disabled"] = @YES;
      if (boolFromAX(AXV(A_FOCUSED), NO)) d[@"focused"] = @YES;
      if (boolFromAX(AXV(A_SELECTED), NO)) d[@"selected"] = @YES;
      [out addObject:d];
    }
  }

  // A closed menu still lists its items and the Help search field.
  if ([role isEqualToString:@"AXMenuBarItem"] && !boolFromAX(AXV(A_SELECTED), NO)) {
    CFRelease(vals);
    return;
  }

  // Children came back in the same batched call — no extra round-trip.
  CFTypeRef childrenRef = AXV(A_CHILDREN);
  if (!axIsMissing(childrenRef) && CFGetTypeID(childrenRef) == CFArrayGetTypeID()) {
    CFArrayRef arr = (CFArrayRef)childrenRef;
    CFIndex n = CFArrayGetCount(arr);
    for (CFIndex k = 0; k < n && (int)out.count < maxElements; k++) {
      AXUIElementRef child = (AXUIElementRef)CFArrayGetValueAtIndex(arr, k);
      walkAX(child, out, seen, depth + 1, maxDepth, maxElements, budget, screen, deferWebAreas);
    }
  }
  CFRelease(vals);
#undef AXV
}

// The visible part of a web area, which is walked apart from its scroll area.
static CGRect scrollClip(AXUIElementRef webEl, CGRect screen) {
  CFTypeRef parent = NULL, posV = NULL, sizeV = NULL;
  CGPoint pos;
  CGSize sz;
  AXUIElementCopyAttributeValue(webEl, kAXParentAttribute, &parent);
  if (!parent) return screen;
  if ([axCopyString((AXUIElementRef)parent, kAXRoleAttribute) isEqualToString:@"AXScrollArea"]) {
    AXUIElementCopyAttributeValue((AXUIElementRef)parent, kAXPositionAttribute, &posV);
    AXUIElementCopyAttributeValue((AXUIElementRef)parent, kAXSizeAttribute, &sizeV);
    if (pointFromAX(posV, &pos) && sizeFromAX(sizeV, &sz))
      screen = CGRectIntersection(screen, CGRectMake(pos.x, pos.y, sz.width, sz.height));
  }
  if (posV) CFRelease(posV);
  if (sizeV) CFRelease(sizeV);
  CFRelease(parent);
  return screen;
}

// Force a Chromium / Electron / AppKit app to build its full accessibility
// tree. These apps lazily expose AX only when an assistive technology asks —
// without this, Chrome/Slack snapshots are nearly empty (just the chrome, no
// web/content elements). Setting these is exactly what a screen reader does.
static void enableEnhancedAX(AXUIElementRef app) {
  if (!app) return;
  AXUIElementSetAttributeValue(app, CFSTR("AXManualAccessibility"), kCFBooleanTrue);
  AXUIElementSetAttributeValue(app, CFSTR("AXEnhancedUserInterface"), kCFBooleanTrue);
}

// Walk one application's tree plus its menu bar / windows (neither is always
// reachable through AXChildren alone, depending on the app).
//
// Priority order matters: app/window chrome gets a bounded slice of the
// element budget, then deferred web areas (page content) get everything left,
// then the menu bar gets a token allowance. `meta`, when non-nil, receives
// window title / page URL / web-content counts for the snapshot root.
static void walkApp(pid_t pid, NSMutableArray *out, NSMutableSet *seen, int maxDepth,
                    int maxElements, CGRect screen, BOOL enableAX,
                    NSMutableDictionary *meta) {
  AXUIElementRef app = AXUIElementCreateApplication(pid);
  if (!app) return;
  AXUIElementSetMessagingTimeout(app, 0.5);
  if (enableAX) enableEnhancedAX(app);

  WalkBudget budget = {0, 20000};
  NSMutableArray *webAreas = [NSMutableArray array];

  int chromeCap = maxElements / 3 < 150 ? maxElements / 3 : 150;
  if (chromeCap < 40) chromeCap = 40;
  int chromeMax = (int)out.count + chromeCap;
  if (chromeMax > maxElements) chromeMax = maxElements;

  // Focused window first so its chrome wins the chrome budget.
  CFTypeRef focusedWin = NULL;
  AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute, &focusedWin);
  if (focusedWin && CFGetTypeID(focusedWin) == AXUIElementGetTypeID()) {
    if (meta && !meta[@"window"]) {
      NSString *wt = trimmed(axCopyString((AXUIElementRef)focusedWin, kAXTitleAttribute), 120);
      if (wt) meta[@"window"] = wt;
    }
    walkAX((AXUIElementRef)focusedWin, out, seen, 0, maxDepth, chromeMax, &budget, screen, webAreas);
  }

  // Remaining windows, then the app element itself (sheets / popovers /
  // windows omitted from AXChildren). `seen` dedupes the overlap.
  CFTypeRef windows = NULL;
  if (AXUIElementCopyAttributeValue(app, kAXWindowsAttribute, &windows) == kAXErrorSuccess &&
      windows && CFGetTypeID(windows) == CFArrayGetTypeID()) {
    CFArrayRef arr = (CFArrayRef)windows;
    for (CFIndex k = 0; k < CFArrayGetCount(arr) && (int)out.count < chromeMax; k++) {
      AXUIElementRef w = (AXUIElementRef)CFArrayGetValueAtIndex(arr, k);
      if (focusedWin && CFEqual(w, focusedWin)) continue;
      // Another full window behind the focused one: one line, not its tree.
      // Dialogs, popovers and menus are separate non-standard windows and
      // still get walked.
      NSString *sub = focusedWin ? axCopyString(w, kAXSubroleAttribute) : nil;
      if ([sub isEqualToString:@"AXStandardWindow"]) {
        if (!gSkipWindows) gSkipWindows = CFArrayCreateMutable(NULL, 0, &kCFTypeArrayCallBacks);
        CFArrayAppendValue(gSkipWindows, w);
        NSString *title = trimmed(axCopyString(w, kAXTitleAttribute), 100);
        CFTypeRef posV = NULL, sizeV = NULL;
        CGPoint pos; CGSize sz;
        AXUIElementCopyAttributeValue(w, kAXPositionAttribute, &posV);
        AXUIElementCopyAttributeValue(w, kAXSizeAttribute, &sizeV);
        if (title && pointFromAX(posV, &pos) && sizeFromAX(sizeV, &sz)) {
          [out addObject:@{
            @"role": @"AXWindow", @"name": title, @"value": @"background window",
            @"cx": @((int)llround(pos.x + sz.width / 2.0)), @"cy": @((int)llround(pos.y + sz.height / 2.0)),
            @"w": @((int)llround(sz.width)), @"h": @((int)llround(sz.height))
          }];
        }
        if (posV) CFRelease(posV);
        if (sizeV) CFRelease(sizeV);
        continue;
      }
      walkAX(w, out, seen, 0, maxDepth, chromeMax, &budget, screen, webAreas);
    }
  }
  walkAX(app, out, seen, 0, maxDepth, chromeMax, &budget, screen, webAreas);
  if (gSkipWindows) CFArrayRemoveAllValues(gSkipWindows);

  // Page content: the deferred web areas get all remaining element budget.
  // Web content nests far deeper than native chrome, so allow extra depth.
  int beforeWeb = (int)out.count;
  for (id wa in webAreas) {
    AXUIElementRef webEl = (__bridge AXUIElementRef)wa;
    if (meta && !meta[@"url"]) {
      NSString *u = axCopyString(webEl, CFSTR("AXURL"));
      if (u.length) meta[@"url"] = trimmed(u, 200);
      CFTypeRef loaded = NULL;
      AXUIElementCopyAttributeValue(webEl, CFSTR("AXLoaded"), &loaded);
      if (loaded && !boolFromAX(loaded, YES)) meta[@"loading"] = @YES;
      if (loaded) CFRelease(loaded);
    }
    walkAX(webEl, out, seen, 0, maxDepth + 14, maxElements, &budget, scrollClip(webEl, screen), NULL);
    if ((int)out.count >= maxElements) break;
  }
  // Lets the feed tell page content from the browser's own toolbar and tabs.
  for (int k = beforeWeb; k < (int)out.count; k++) out[k][@"web"] = @YES;
  if (meta) {
    meta[@"webAreas"] = @([meta[@"webAreas"] intValue] + (int)webAreas.count);
    meta[@"webEls"] = @([meta[@"webEls"] intValue] + ((int)out.count - beforeWeb));
  }

  // Menu bar last, tightly capped — status items matter, full menus rarely do.
  CFTypeRef menuBar = NULL;
  if (AXUIElementCopyAttributeValue(app, kAXMenuBarAttribute, &menuBar) == kAXErrorSuccess &&
      menuBar) {
    int menuMax = (int)out.count + 30;
    walkAX((AXUIElementRef)menuBar, out, seen, 0, 4,
           menuMax < maxElements ? menuMax : maxElements, &budget, screen, NULL);
    CFRelease(menuBar);
  }

  if (windows) CFRelease(windows);
  if (focusedWin) CFRelease(focusedWin);
  CFRelease(app);
}

// Exact (case-insensitive) match first, then substring either way — the model
// may say "Chrome" for "Google Chrome" or "Brave" for "Brave Browser".
static NSRunningApplication *runningAppForName(NSString *name) {
  NSRunningApplication *fuzzy = nil;
  for (NSRunningApplication *a in NSWorkspace.sharedWorkspace.runningApplications) {
    if (a.activationPolicy != NSApplicationActivationPolicyRegular) continue;
    NSString *ln = a.localizedName;
    if (!ln) continue;
    if ([ln caseInsensitiveCompare:name] == NSOrderedSame) return a;
    if (!fuzzy && ([ln rangeOfString:name options:NSCaseInsensitiveSearch].location != NSNotFound ||
                   [name rangeOfString:ln options:NSCaseInsensitiveSearch].location != NSNotFound))
      fuzzy = a;
  }
  return fuzzy;
}

static pid_t pidForName(NSString *name) {
  NSRunningApplication *a = runningAppForName(name);
  return a ? a.processIdentifier : 0;
}

// NSWorkspace.frontmostApplication is a snapshot AppKit refreshes only when
// the main run loop spins. Electron's main loop pumps constantly, but a plain
// CLI process (tests/harness) never does — its snapshot stays frozen at
// launch state forever. Pump briefly in that case so the read is live.
//
// The process manager answers the same question directly, live and in
// microseconds, so the 50ms pump is only the fallback. Deprecated since 10.9
// but still the one call that is both current and loop-free.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
static pid_t frontProcessPid(void) {
  ProcessSerialNumber psn;
  pid_t pid = 0;
  if (GetFrontProcess(&psn) == noErr) GetProcessPID(&psn, &pid);
  return pid;
}
#pragma clang diagnostic pop

static NSRunningApplication *liveFrontmostApp(void) {
  pid_t pid = frontProcessPid();
  NSRunningApplication *app = pid ? [NSRunningApplication runningApplicationWithProcessIdentifier:pid] : nil;
  if (app) return app;
  if (NSApp == nil && NSThread.isMainThread)
    CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0.05, false);
  return NSWorkspace.sharedWorkspace.frontmostApplication;
}

static pid_t pidForBundleId(NSString *bundleId) {
  for (NSRunningApplication *a in NSWorkspace.sharedWorkspace.runningApplications) {
    if ([a.bundleIdentifier isEqualToString:bundleId]) return a.processIdentifier;
  }
  return 0;
}

// ── Snapshot ─────────────────────────────────────────────────────────

static NSString *buildSnapshot(pid_t pid, NSString *appName, int maxElements, int maxDepth,
                               BOOL includeControlCenter) {
  // The walk allocates short-lived objects for thousands of nodes; drain them
  // when the capture returns instead of at the end of the run-loop iteration.
  @autoreleasepool {
  CGRect mainScreen = CGDisplayBounds(CGMainDisplayID());

  // Filter elements against the union of ALL displays — an element on a
  // secondary display is still on screen and still clickable.
  CGRect bounds = mainScreen;
  CGDirectDisplayID ids[8];
  uint32_t displayCount = 0;
  if (CGGetActiveDisplayList(8, ids, &displayCount) == kCGErrorSuccess) {
    for (uint32_t k = 0; k < displayCount; k++) bounds = CGRectUnion(bounds, CGDisplayBounds(ids[k]));
  }

  CGEventRef ev = CGEventCreate(NULL);
  CGPoint mouse = ev ? CGEventGetLocation(ev) : CGPointZero;
  if (ev) CFRelease(ev);

  NSMutableArray *elements = [NSMutableArray array];
  NSMutableSet *seen = [NSMutableSet set];
  NSMutableDictionary *meta = [NSMutableDictionary dictionary];
  if (pid) walkApp(pid, elements, seen, maxDepth, maxElements, bounds, YES, meta);

  // Control Center owns the right-hand menu-bar status items (Bluetooth,
  // Wi-Fi, etc.) and their popovers on modern macOS.
  if (includeControlCenter && (int)elements.count < maxElements) {
    pid_t ccPid = pidForBundleId(@"com.apple.controlcenter");
    if (ccPid && ccPid != pid) walkApp(ccPid, elements, seen, maxDepth, maxElements, bounds, NO, nil);
  }

  NSMutableDictionary *root = [NSMutableDictionary dictionary];
  root[@"screen"] = @{
    @"width" : @((int)llround(mainScreen.size.width)),
    @"height" : @((int)llround(mainScreen.size.height))
  };
  root[@"bounds"] = @{
    @"x" : @((int)llround(bounds.origin.x)),
    @"y" : @((int)llround(bounds.origin.y)),
    @"w" : @((int)llround(bounds.size.width)),
    @"h" : @((int)llround(bounds.size.height))
  };
  root[@"mouse"] = @{@"x" : @((int)llround(mouse.x)), @"y" : @((int)llround(mouse.y))};
  root[@"frontmostApp"] = appName ?: @"unknown";
  if (meta[@"window"]) root[@"window"] = meta[@"window"];
  if (meta[@"url"]) root[@"url"] = meta[@"url"];
  if (meta[@"loading"]) root[@"loading"] = @YES;
  root[@"webAreas"] = meta[@"webAreas"] ?: @0;
  root[@"webEls"] = meta[@"webEls"] ?: @0;
  root[@"elements"] = elements;

  NSError *err = nil;
  NSData *json = [NSJSONSerialization dataWithJSONObject:root options:0 error:&err];
  if (!json) return @"{\"error\":\"serialize failed\"}";
  return [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
  } // @autoreleasepool
}

static void clampLimits(int *maxElements, int *maxDepth) {
  if (*maxElements < 10) *maxElements = 10;
  int cap = gOffscreen ? 6000 : 800;
  if (*maxElements > cap) *maxElements = cap;
  if (*maxDepth < 2) *maxDepth = 2;
  if (*maxDepth > 48) *maxDepth = 48;
}

static Napi::Value CaptureUI(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  int maxElements = info.Length() > 0 && info[0].IsNumber() ? info[0].As<Napi::Number>().Int32Value() : 400;
  int maxDepth = info.Length() > 1 && info[1].IsNumber() ? info[1].As<Napi::Number>().Int32Value() : 24;
  gOffscreen = info.Length() > 3 && info[3].IsBoolean() && info[3].As<Napi::Boolean>().Value();
  clampLimits(&maxElements, &maxDepth);
  int maxText = info.Length() > 2 && info[2].IsNumber() ? info[2].As<Napi::Number>().Int32Value() : 0;
  NSRunningApplication *front = liveFrontmostApp();
  pid_t pid = front ? front.processIdentifier : 0;
  gMaxText = maxText > 0 ? (NSUInteger)(maxText > 4000 ? 4000 : maxText) : 0;
  NSString *json = buildSnapshot(pid, front.localizedName, maxElements, maxDepth, YES);
  gMaxText = 0;
  gOffscreen = NO;
  return Napi::String::New(env, json.UTF8String);
}

// scrollToElement(role, name, cx, cy, maxText) — bring an element from an
// off-screen capture into view. The arguments must be exactly what that
// capture reported; false when it is gone or its app can't scroll to it.
static Napi::Value ScrollToElement(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  if (info.Length() < 5) return Napi::Boolean::New(env, false);
  NSString *role = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];
  NSString *name = [NSString stringWithUTF8String:info[1].As<Napi::String>().Utf8Value().c_str()];
  NSRunningApplication *front = liveFrontmostApp();
  if (!front) return Napi::Boolean::New(env, false);
  gRevealKey = [NSString stringWithFormat:@"%@|%@|%ld|%ld", role, name,
                                          (long)info[2].As<Napi::Number>().Int64Value(),
                                          (long)info[3].As<Napi::Number>().Int64Value()];
  gRevealed = NO;
  gOffscreen = YES;
  gMaxText = info[4].As<Napi::Number>().Uint32Value();
  buildSnapshot(front.processIdentifier, front.localizedName, 6000, 48, NO);
  BOOL ok = gRevealed;
  gRevealKey = nil;
  gRevealed = NO;
  gOffscreen = NO;
  gMaxText = 0;
  return Napi::Boolean::New(env, ok);
}

// frontmostApp() — name of the app that has keyboard focus right now.
// Cheap enough to call before every keystroke.
static Napi::Value FrontmostApp(const Napi::CallbackInfo &info) {
  @autoreleasepool {
    NSString *name = liveFrontmostApp().localizedName;
    return Napi::String::New(info.Env(), name ? name.UTF8String : "");
  }
}

// captureApp(name, maxElements?, maxDepth?) — snapshot a specific app by name
// regardless of focus (used for diagnostics / targeting a known app).
static Napi::Value CaptureApp(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsString())
    return Napi::String::New(env, "{\"error\":\"name required\"}");
  NSString *name = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];
  int maxElements = info.Length() > 1 && info[1].IsNumber() ? info[1].As<Napi::Number>().Int32Value() : 400;
  int maxDepth = info.Length() > 2 && info[2].IsNumber() ? info[2].As<Napi::Number>().Int32Value() : 24;
  clampLimits(&maxElements, &maxDepth);
  pid_t pid = pidForName(name);
  if (!pid) return Napi::String::New(env, "{\"error\":\"app not running\"}");
  return Napi::String::New(env, buildSnapshot(pid, name, maxElements, maxDepth, YES).UTF8String);
}

// ── Mouse ────────────────────────────────────────────────────────────

static CGPoint currentMouse() {
  CGEventRef ev = CGEventCreate(NULL);
  CGPoint p = ev ? CGEventGetLocation(ev) : CGPointZero;
  if (ev) CFRelease(ev);
  return p;
}

static void postMove(CGPoint pt) {
  CGWarpMouseCursorPosition(pt);
  CGAssociateMouseAndMouseCursorPosition(true);
  CGEventRef ev = CGEventCreateMouseEvent(NULL, kCGEventMouseMoved, pt, kCGMouseButtonLeft);
  if (ev) {
    CGEventPost(kCGHIDEventTap, ev);
    CFRelease(ev);
  }
}

static Napi::Value MoveMouse(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  double x = info[0].As<Napi::Number>().DoubleValue();
  double y = info[1].As<Napi::Number>().DoubleValue();
  postMove(CGPointMake(x, y));
  return Napi::Boolean::New(env, true);
}

static Napi::Value GetMousePos(const Napi::CallbackInfo &info) {
  CGPoint p = currentMouse();
  Napi::Object o = Napi::Object::New(info.Env());
  o.Set("x", Napi::Number::New(info.Env(), p.x));
  o.Set("y", Napi::Number::New(info.Env(), p.y));
  return o;
}

// ── Cursor visibility ────────────────────────────────────────────────
// Reference-counted at the OS level: every hide must be balanced by a show,
// or the cursor stays gone until the process exits. The JS side guards the
// pairing. Hiding lets the overlay's purple arrow read as the real cursor.
//
// CGDisplayHideCursor only affects the cursor while the calling app is
// frontmost — useless here, since the whole point is driving OTHER apps.
// The (private, but long-stable and widely used — Synergy/Barrier et al.)
// CGSSetConnectionProperty "SetsCursorInBackground" lifts that restriction,
// so the system cursor actually disappears and the overlay's purple arrow
// becomes THE cursor.
typedef int CGSConnectionID;
extern "C" CGSConnectionID CGSMainConnectionID(void);
extern "C" CGError CGSSetConnectionProperty(CGSConnectionID cid, CGSConnectionID targetCID,
                                            CFStringRef key, CFTypeRef value);

static void allowBackgroundCursorControl(void) {
  static bool done = false;
  if (done) return;
  done = true;
  @try {
    CGSConnectionID cid = CGSMainConnectionID();
    CGSSetConnectionProperty(cid, cid, CFSTR("SetsCursorInBackground"), kCFBooleanTrue);
  } @catch (NSException *e) {
    // private API unavailable — hide will only work while we're frontmost
  }
}

static Napi::Value HideCursor(const Napi::CallbackInfo &info) {
  allowBackgroundCursorControl();
  CGDisplayHideCursor(CGMainDisplayID());
  return Napi::Boolean::New(info.Env(), true);
}

static Napi::Value ShowCursor(const Napi::CallbackInfo &info) {
  CGDisplayShowCursor(CGMainDisplayID());
  return Napi::Boolean::New(info.Env(), true);
}

static void postClick(CGPoint pt, BOOL right, int clickState) {
  CGEventType downT = right ? kCGEventRightMouseDown : kCGEventLeftMouseDown;
  CGEventType upT = right ? kCGEventRightMouseUp : kCGEventLeftMouseUp;
  CGMouseButton btn = right ? kCGMouseButtonRight : kCGMouseButtonLeft;
  CGEventRef down = CGEventCreateMouseEvent(NULL, downT, pt, btn);
  CGEventRef up = CGEventCreateMouseEvent(NULL, upT, pt, btn);
  if (down) {
    CGEventSetIntegerValueField(down, kCGMouseEventClickState, clickState);
    CGEventPost(kCGHIDEventTap, down);
    CFRelease(down);
  }
  if (up) {
    CGEventSetIntegerValueField(up, kCGMouseEventClickState, clickState);
    CGEventPost(kCGHIDEventTap, up);
    CFRelease(up);
  }
}

// click(x?, y?, right?) — moves to (x,y) first when provided.
static Napi::Value Click(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  CGPoint pt = currentMouse();
  if (info.Length() >= 2 && info[0].IsNumber() && info[1].IsNumber()) {
    pt = CGPointMake(info[0].As<Napi::Number>().DoubleValue(), info[1].As<Napi::Number>().DoubleValue());
    postMove(pt);
    usleep(40000);
  }
  BOOL right = info.Length() >= 3 && info[2].IsBoolean() && info[2].As<Napi::Boolean>().Value();
  postClick(pt, right, 1);
  return Napi::Boolean::New(env, true);
}

static Napi::Value DoubleClick(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  CGPoint pt = currentMouse();
  if (info.Length() >= 2 && info[0].IsNumber() && info[1].IsNumber()) {
    pt = CGPointMake(info[0].As<Napi::Number>().DoubleValue(), info[1].As<Napi::Number>().DoubleValue());
    postMove(pt);
    usleep(40000);
  }
  postClick(pt, NO, 1);
  postClick(pt, NO, 2);
  return Napi::Boolean::New(env, true);
}

// mouseButton(down) — left button press or release at the pointer, for drags
// and press-and-hold. Every press must be paired with a release.
static Napi::Value MouseButton(const Napi::CallbackInfo &info) {
  BOOL down = info.Length() >= 1 && info[0].IsBoolean() && info[0].As<Napi::Boolean>().Value();
  CGEventRef ev = CGEventCreateMouseEvent(NULL, down ? kCGEventLeftMouseDown : kCGEventLeftMouseUp,
                                          currentMouse(), kCGMouseButtonLeft);
  if (ev) {
    CGEventSetIntegerValueField(ev, kCGMouseEventClickState, 1);
    CGEventPost(kCGHIDEventTap, ev);
    CFRelease(ev);
  }
  return Napi::Boolean::New(info.Env(), ev != NULL);
}

// dragMouse(x, y) — pointer motion with the left button held. Apps ignore
// plain mouse-moved events while a button is down.
static Napi::Value DragMouse(const Napi::CallbackInfo &info) {
  CGPoint pt = CGPointMake(info[0].As<Napi::Number>().DoubleValue(), info[1].As<Napi::Number>().DoubleValue());
  CGWarpMouseCursorPosition(pt);
  CGAssociateMouseAndMouseCursorPosition(true);
  CGEventRef ev = CGEventCreateMouseEvent(NULL, kCGEventLeftMouseDragged, pt, kCGMouseButtonLeft);
  if (ev) {
    CGEventPost(kCGHIDEventTap, ev);
    CFRelease(ev);
  }
  return Napi::Boolean::New(info.Env(), ev != NULL);
}

static Napi::Value Scroll(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  int dx = info.Length() > 0 && info[0].IsNumber() ? info[0].As<Napi::Number>().Int32Value() : 0;
  int dy = info.Length() > 1 && info[1].IsNumber() ? info[1].As<Napi::Number>().Int32Value() : 0;
  CGEventRef ev = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 2, dy, dx);
  if (ev) {
    CGEventPost(kCGHIDEventTap, ev);
    CFRelease(ev);
  }
  return Napi::Boolean::New(env, true);
}

// ── Keyboard ─────────────────────────────────────────────────────────

static CGKeyCode keyCodeForName(NSString *raw) {
  NSString *n = raw.lowercaseString;
  static NSDictionary *map = nil;
  if (!map) {
    map = @{
      @"a" : @0, @"s" : @1, @"d" : @2, @"f" : @3, @"h" : @4, @"g" : @5, @"z" : @6, @"x" : @7,
      @"c" : @8, @"v" : @9, @"b" : @11, @"q" : @12, @"w" : @13, @"e" : @14, @"r" : @15,
      @"y" : @16, @"t" : @17, @"1" : @18, @"2" : @19, @"3" : @20, @"4" : @21, @"6" : @22,
      @"5" : @23, @"=" : @24, @"9" : @25, @"7" : @26, @"-" : @27, @"8" : @28, @"0" : @29,
      @"]" : @30, @"o" : @31, @"u" : @32, @"[" : @33, @"i" : @34, @"p" : @35, @"l" : @37,
      @"j" : @38, @"'" : @39, @"k" : @40, @";" : @41, @"\\" : @42, @"," : @43, @"/" : @44,
      @"n" : @45, @"m" : @46, @"." : @47, @"`" : @50,
      @"return" : @36, @"enter" : @36, @"tab" : @48, @"space" : @49, @" " : @49,
      @"delete" : @51, @"backspace" : @51, @"forwarddelete" : @117, @"escape" : @53, @"esc" : @53,
      @"left" : @123, @"right" : @124, @"down" : @125, @"up" : @126,
      @"arrowleft" : @123, @"arrowright" : @124, @"arrowdown" : @125, @"arrowup" : @126,
      @"home" : @115, @"end" : @119, @"pageup" : @116, @"pagedown" : @121,
      @"f1" : @122, @"f2" : @120, @"f3" : @99, @"f4" : @118, @"f5" : @96, @"f6" : @97
    };
  }
  NSNumber *code = map[n];
  return code ? (CGKeyCode)code.intValue : (CGKeyCode)0xFFFF;
}

static CGEventFlags flagsFromArray(const Napi::Array &mods) {
  CGEventFlags flags = 0;
  for (uint32_t i = 0; i < mods.Length(); i++) {
    Napi::Value v = mods[i];
    if (!v.IsString()) continue;
    std::string m = v.As<Napi::String>().Utf8Value();
    for (auto &c : m) c = (char)tolower(c);
    if (m == "cmd" || m == "command" || m == "meta" || m == "super") flags |= kCGEventFlagMaskCommand;
    else if (m == "shift") flags |= kCGEventFlagMaskShift;
    else if (m == "alt" || m == "option" || m == "opt") flags |= kCGEventFlagMaskAlternate;
    else if (m == "ctrl" || m == "control") flags |= kCGEventFlagMaskControl;
    else if (m == "fn") flags |= kCGEventFlagMaskSecondaryFn;
  }
  return flags;
}

// Virtual keycodes for the modifier keys, posted as real key events so the
// system's modifier state returns cleanly to "none" afterwards. Setting flags
// on the main key alone (without a matching modifier key-up) leaves the
// modifier logically stuck down — which then bleeds into typed text, e.g. a
// later "t" becoming Cmd+T (a new browser tab). This was a real bug.
struct ModKey {
  CGEventFlags mask;
  CGKeyCode code;
};
static const ModKey kModKeys[] = {{kCGEventFlagMaskCommand, 55},
                                  {kCGEventFlagMaskShift, 56},
                                  {kCGEventFlagMaskAlternate, 58},
                                  {kCGEventFlagMaskControl, 59}};

static void postKey(CGKeyCode code, BOOL keyDown, CGEventFlags flags) {
  CGEventRef ev = CGEventCreateKeyboardEvent(NULL, code, keyDown);
  if (!ev) return;
  CGEventSetFlags(ev, flags);
  CGEventPost(kCGHIDEventTap, ev);
  CFRelease(ev);
}

static Napi::Value PressKey(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsString())
    return Napi::Boolean::New(env, false);
  NSString *name = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];
  CGKeyCode code = keyCodeForName(name);
  if (code == 0xFFFF) return Napi::Boolean::New(env, false);
  CGEventFlags flags = (info.Length() > 1 && info[1].IsArray()) ? flagsFromArray(info[1].As<Napi::Array>()) : 0;

  // Press each requested modifier down (as a real key), accumulating flags.
  CGEventFlags acc = 0;
  for (const ModKey &m : kModKeys) {
    if (flags & m.mask) {
      acc |= m.mask;
      postKey(m.code, true, acc);
    }
  }
  // The main key, with all modifiers held.
  postKey(code, true, acc);
  usleep(8000);
  postKey(code, false, acc);
  // Release modifiers in reverse, clearing flags back down to none.
  for (int i = (int)(sizeof(kModKeys) / sizeof(kModKeys[0])) - 1; i >= 0; i--) {
    if (flags & kModKeys[i].mask) {
      acc &= ~kModKeys[i].mask;
      postKey(kModKeys[i].code, false, acc);
    }
  }
  return Napi::Boolean::New(env, true);
}

// Type arbitrary text via unicode events (layout-independent), one composed
// character at a time so long strings land reliably.
static Napi::Value TypeText(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsString())
    return Napi::Boolean::New(env, false);
  NSString *text = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];

  [text enumerateSubstringsInRange:NSMakeRange(0, text.length)
                           options:NSStringEnumerationByComposedCharacterSequences
                        usingBlock:^(NSString *sub, NSRange r, NSRange er, BOOL *stop) {
                          NSUInteger len = sub.length;
                          if (len == 0 || len > 8) return;
                          UniChar buf[8];
                          [sub getCharacters:buf range:NSMakeRange(0, len)];
                          CGEventRef down = CGEventCreateKeyboardEvent(NULL, 0, true);
                          CGEventRef up = CGEventCreateKeyboardEvent(NULL, 0, false);
                          if (down) {
                            // Force NO modifiers — a lingering Cmd/Ctrl would turn a
                            // plain character into a shortcut (e.g. "t" → Cmd+T).
                            CGEventSetFlags(down, 0);
                            CGEventKeyboardSetUnicodeString(down, len, buf);
                            CGEventPost(kCGHIDEventTap, down);
                            CFRelease(down);
                          }
                          if (up) {
                            CGEventSetFlags(up, 0);
                            CGEventKeyboardSetUnicodeString(up, len, buf);
                            CGEventPost(kCGHIDEventTap, up);
                            CFRelease(up);
                          }
                          usleep(3000);
                        }];
  return Napi::Boolean::New(env, true);
}

// ── App activation ───────────────────────────────────────────────────

static Napi::Value ActivateApp(const Napi::CallbackInfo &info) {
  Napi::Env env = info.Env();
  if (info.Length() < 1 || !info[0].IsString())
    return Napi::Boolean::New(env, false);
  NSString *name = [NSString stringWithUTF8String:info[0].As<Napi::String>().Utf8Value().c_str()];

  NSRunningApplication *a = runningAppForName(name);
  if (a) {
    [a activateWithOptions:NSApplicationActivateAllWindows];
    AXUIElementRef app = AXUIElementCreateApplication(a.processIdentifier);
    if (app) {
      // Belt and braces for cooperative activation: AXFrontmost + raising the
      // main window work from any AX-trusted process. Also kick off AX-tree
      // construction now so it's populated by the next snapshot.
      AXUIElementSetAttributeValue(app, kAXFrontmostAttribute, kCFBooleanTrue);
      CFTypeRef win = NULL;
      if (AXUIElementCopyAttributeValue(app, kAXMainWindowAttribute, &win) == kAXErrorSuccess &&
          win) {
        AXUIElementPerformAction((AXUIElementRef)win, kAXRaiseAction);
        CFRelease(win);
      }
      enableEnhancedAX(app);
      CFRelease(app);
    }
    return Napi::Boolean::New(env, true);
  }
  // Not running — launch it by name.
  BOOL ok = [NSWorkspace.sharedWorkspace launchApplication:name];
  return Napi::Boolean::New(env, ok);
}

// ── Permission ───────────────────────────────────────────────────────

static Napi::Value HasAccessibility(const Napi::CallbackInfo &info) {
  return Napi::Boolean::New(info.Env(), AXIsProcessTrusted());
}

static Napi::Value PromptAccessibility(const Napi::CallbackInfo &info) {
  NSDictionary *opts = @{(__bridge id)kAXTrustedCheckOptionPrompt : @YES};
  BOOL trusted = AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)opts);
  return Napi::Boolean::New(info.Env(), trusted);
}

static Napi::Object Init(Napi::Env env, Napi::Object exports) {
  exports.Set("captureUI", Napi::Function::New(env, CaptureUI));
  exports.Set("scrollToElement", Napi::Function::New(env, ScrollToElement));
  exports.Set("captureApp", Napi::Function::New(env, CaptureApp));
  exports.Set("frontmostApp", Napi::Function::New(env, FrontmostApp));
  exports.Set("moveMouse", Napi::Function::New(env, MoveMouse));
  exports.Set("getMousePos", Napi::Function::New(env, GetMousePos));
  exports.Set("hideCursor", Napi::Function::New(env, HideCursor));
  exports.Set("showCursor", Napi::Function::New(env, ShowCursor));
  exports.Set("click", Napi::Function::New(env, Click));
  exports.Set("doubleClick", Napi::Function::New(env, DoubleClick));
  exports.Set("mouseButton", Napi::Function::New(env, MouseButton));
  exports.Set("dragMouse", Napi::Function::New(env, DragMouse));
  exports.Set("scroll", Napi::Function::New(env, Scroll));
  exports.Set("pressKey", Napi::Function::New(env, PressKey));
  exports.Set("typeText", Napi::Function::New(env, TypeText));
  exports.Set("activateApp", Napi::Function::New(env, ActivateApp));
  exports.Set("hasAccessibility", Napi::Function::New(env, HasAccessibility));
  exports.Set("promptAccessibility", Napi::Function::New(env, PromptAccessibility));
  return exports;
}

NODE_API_MODULE(mac_input, Init)
