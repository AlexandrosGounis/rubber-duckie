// duckie pointer: a click-through overlay that draws a red arrow (and an
// optional label) next to a screen rectangle. A separate process because
// AppKit windows need a real NSApplication run loop, which a plain Node
// process does not have. Driven by JSON lines on stdin; exits on EOF.
//   {"cmd":"show","x":10,"y":20,"w":100,"h":30,"text":"Type here","ms":30000}
//   {"cmd":"show","text":"Done. Results are sorted by price.","ms":60000}   caption, no arrow
//   {"cmd":"hide"}
//   {"cmd":"cursor","ms":4000}   purple pointer for that long; ms 0 restores the system one
// x/y/w/h are global display points, top-left origin (the AX/CGEvent space).
// A message also goes away as soon as the person clicks, scrolls or types.
#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>

static const CGFloat kGap = 5, kDX = 62, kDY = 40, kPadX = 11, kPadY = 6, kBounce = 9;

@interface OverlayWindow : NSWindow
@end
@implementation OverlayWindow
- (BOOL)canBecomeKeyWindow { return NO; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@interface PointerView : NSView
@property NSRect target;
@property BOOL caption;
@property(copy) NSString *text;
@property CGVector dir;
@end

@implementation PointerView
- (BOOL)isFlipped { return YES; }

// The arrow comes from the upper left and stops just short of the target's
// top-left corner, so it never covers the element. It switches to the right
// side or to below only when the screen edge leaves no room.
- (void)layoutArrow:(NSPoint *)tip tail:(NSPoint *)tail label:(NSRect *)label attrs:(NSDictionary *)attrs {
  NSRect b = self.bounds, t = self.target;
  NSSize ts = self.text.length ? [self.text sizeWithAttributes:attrs] : NSZeroSize;
  CGFloat lw = ts.width ? ceil(ts.width) + 2 * kPadX : 0, lh = ts.width ? ceil(ts.height) + 2 * kPadY : 0;
  CGFloat need = kGap + kDX + lw + 8;
  BOOL left = NSMinX(t) - need >= NSMinX(b) || NSMaxX(t) + need > NSMaxX(b);
  BOOL top = NSMinY(t) - kGap - kDY - lh / 2 - 4 >= NSMinY(b);
  CGFloat sx = left ? -1 : 1, sy = top ? -1 : 1;
  *tip = NSMakePoint(left ? NSMinX(t) - kGap : NSMaxX(t) + kGap, top ? NSMinY(t) - kGap : NSMaxY(t) + kGap);
  *tail = NSMakePoint(tip->x + sx * kDX, tip->y + sy * kDY);
  CGFloat lx = left ? tail->x - lw - 2 : tail->x + 2;
  lx = MAX(NSMinX(b) + 4, MIN(lx, NSMaxX(b) - lw - 4));
  *label = NSMakeRect(lx, tail->y - lh / 2, lw, lh);
  CGFloat len = hypot(tip->x - tail->x, tip->y - tail->y);
  self.dir = CGVectorMake((tip->x - tail->x) / len, (tip->y - tail->y) / len);
}

- (void)drawPill:(NSRect)label attrs:(NSDictionary *)attrs {
  NSColor *red = [NSColor colorWithSRGBRed:0.93 green:0.11 blue:0.14 alpha:1];
  CGFloat r = MIN(label.size.height / 2, 18);
  NSBezierPath *pill = [NSBezierPath bezierPathWithRoundedRect:label xRadius:r yRadius:r];
  [red setFill];
  [pill fill];
  [NSColor.whiteColor setStroke];
  pill.lineWidth = 2;
  [pill stroke];
  [self.text drawInRect:NSInsetRect(label, kPadX, kPadY) withAttributes:attrs];
}

// Commentary with no target: a red banner low on the screen, out of the way
// of most content, wrapped to at most 60% of the width.
- (void)drawCaption {
  NSDictionary *attrs = @{
    NSFontAttributeName : [NSFont systemFontOfSize:18 weight:NSFontWeightSemibold],
    NSForegroundColorAttributeName : NSColor.whiteColor
  };
  NSRect b = self.bounds;
  NSRect ts = [self.text boundingRectWithSize:NSMakeSize(b.size.width * 0.6, 400)
                                      options:NSStringDrawingUsesLineFragmentOrigin
                                   attributes:attrs];
  CGFloat w = ceil(ts.size.width) + 2 * kPadX + 8, h = ceil(ts.size.height) + 2 * kPadY + 6;
  NSRect label = NSMakeRect(NSMidX(b) - w / 2, NSMaxY(b) - h - 96, w, h);
  [self drawPill:label attrs:attrs];
}

- (void)drawRect:(NSRect)dirty {
  if (self.caption) {
    if (self.text.length) [self drawCaption];
    return;
  }
  NSDictionary *attrs = @{
    NSFontAttributeName : [NSFont systemFontOfSize:15 weight:NSFontWeightSemibold],
    NSForegroundColorAttributeName : NSColor.whiteColor
  };
  NSPoint tip, tail;
  NSRect label;
  [self layoutArrow:&tip tail:&tail label:&label attrs:attrs];
  NSColor *red = [NSColor colorWithSRGBRed:0.93 green:0.11 blue:0.14 alpha:1];

  NSBezierPath *arrow = [NSBezierPath bezierPath];
  [arrow moveToPoint:tail];
  [arrow lineToPoint:tip];
  CGFloat a = atan2(tail.y - tip.y, tail.x - tip.x);
  for (int s = -1; s <= 1; s += 2) {
    [arrow moveToPoint:tip];
    [arrow lineToPoint:NSMakePoint(tip.x + 18 * cos(a + s * 0.5), tip.y + 18 * sin(a + s * 0.5))];
  }
  arrow.lineCapStyle = NSLineCapStyleRound;
  arrow.lineJoinStyle = NSLineJoinStyleRound;
  // White casing keeps the arrow readable on red or dark backgrounds.
  [NSColor.whiteColor setStroke];
  arrow.lineWidth = 9;
  [arrow stroke];
  [red setStroke];
  arrow.lineWidth = 5;
  [arrow stroke];

  if (label.size.width > 0) [self drawPill:label attrs:attrs];
}
@end

// Stand-in pointer shown while the agent drives the mouse. The system cursor
// is hidden for that time; both come back on their own if this process dies.
@interface CursorView : NSView
@end
@implementation CursorView
- (BOOL)isFlipped { return YES; }
- (void)drawRect:(NSRect)dirty {
  static const CGFloat pts[][2] = {{2, 1}, {2, 19}, {6.3, 15}, {9.6, 22.3}, {12.6, 21}, {9.4, 13.9}, {15.2, 13.9}};
  NSBezierPath *p = [NSBezierPath bezierPath];
  [p moveToPoint:NSMakePoint(pts[0][0], pts[0][1])];
  for (int i = 1; i < 7; i++) [p lineToPoint:NSMakePoint(pts[i][0], pts[i][1])];
  [p closePath];
  p.lineJoinStyle = NSLineJoinStyleRound;
  [[NSColor colorWithSRGBRed:0.58 green:0.2 blue:0.92 alpha:1] setFill];
  [p fill];
  [NSColor.whiteColor setStroke];
  p.lineWidth = 1.6;
  [p stroke];
}
@end

typedef int CGSConnectionID;
extern CGSConnectionID CGSMainConnectionID(void);
extern CGError CGSSetConnectionProperty(CGSConnectionID cid, CGSConnectionID target, CFStringRef key, CFTypeRef value);

@interface Controller : NSObject
@property OverlayWindow *window;
@property PointerView *view;
@property NSUInteger generation;
@property NSTimeInterval shownAt;
@property OverlayWindow *cursorWindow;
@property NSTimer *cursorTimer;
@property NSUInteger cursorGeneration;
@end

@implementation Controller
- (void)hide {
  self.generation++;
  [self.window orderOut:nil];
}

// The person acted, so the message has done its job. Events we synthesize
// ourselves carry a source pid and are ignored, as is anything within the
// first moments after the message appears.
- (void)watchUser {
  NSEventMask mask = NSEventMaskLeftMouseDown | NSEventMaskRightMouseDown | NSEventMaskKeyDown | NSEventMaskScrollWheel;
  [NSEvent addGlobalMonitorForEventsMatchingMask:mask handler:^(NSEvent *e) {
    if (!self.window.isVisible) return;
    if (NSProcessInfo.processInfo.systemUptime - self.shownAt < 0.4) return;
    CGEventRef cg = e.CGEvent;
    if (cg && CGEventGetIntegerValueField(cg, kCGEventSourceUnixProcessID) != 0) return;
    [self hide];
  }];
}

- (void)moveCursor {
  NSPoint m = NSEvent.mouseLocation;
  [self.cursorWindow setFrameOrigin:NSMakePoint(m.x - 2, m.y - 26 + 1)];
}

- (void)cursorOff {
  if (!self.cursorTimer) return;
  [self.cursorTimer invalidate];
  self.cursorTimer = nil;
  [self.cursorWindow orderOut:nil];
  CGDisplayShowCursor(CGMainDisplayID());
}

- (void)cursor:(double)ms {
  NSUInteger gen = ++self.cursorGeneration;
  if (ms <= 0) return [self cursorOff];
  if (!self.cursorWindow) {
    self.cursorWindow = [[OverlayWindow alloc] initWithContentRect:NSMakeRect(0, 0, 20, 26) styleMask:NSWindowStyleMaskBorderless
                                                            backing:NSBackingStoreBuffered defer:NO];
    self.cursorWindow.opaque = NO;
    self.cursorWindow.backgroundColor = NSColor.clearColor;
    self.cursorWindow.hasShadow = NO;
    self.cursorWindow.ignoresMouseEvents = YES;
    self.cursorWindow.level = NSScreenSaverWindowLevel + 1;
    self.cursorWindow.collectionBehavior = self.window ? self.window.collectionBehavior
        : (NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorStationary |
           NSWindowCollectionBehaviorFullScreenAuxiliary | NSWindowCollectionBehaviorIgnoresCycle);
    self.cursorWindow.contentView = [[CursorView alloc] initWithFrame:NSMakeRect(0, 0, 20, 26)];
    // Without this a background process cannot hide the cursor at all.
    CGSConnectionID cid = CGSMainConnectionID();
    CGSSetConnectionProperty(cid, cid, CFSTR("SetsCursorInBackground"), kCFBooleanTrue);
  }
  if (!self.cursorTimer) {
    CGDisplayHideCursor(CGMainDisplayID());
    [self moveCursor];
    [self.cursorWindow orderFrontRegardless];
    self.cursorTimer = [NSTimer scheduledTimerWithTimeInterval:1.0 / 90 target:self selector:@selector(moveCursor)
                                                       userInfo:nil repeats:YES];
    [NSRunLoop.mainRunLoop addTimer:self.cursorTimer forMode:NSRunLoopCommonModes];
  }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(ms * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
    if (self.cursorGeneration == gen) [self cursorOff];
  });
}

- (void)show:(NSDictionary *)m {
  CGFloat primaryH = NSScreen.screens.firstObject.frame.size.height;
  CGFloat x = [m[@"x"] doubleValue], y = [m[@"y"] doubleValue];
  CGFloat w = [m[@"w"] doubleValue], h = [m[@"h"] doubleValue];
  BOOL caption = m[@"x"] == nil;
  NSScreen *screen = NSScreen.screens.firstObject;
  for (NSScreen *s in NSScreen.screens) {
    if (caption) break;
    if (NSPointInRect(NSMakePoint(x + w / 2, primaryH - (y + h / 2)), s.frame)) screen = s;
  }
  NSRect f = screen.frame;
  if (!self.window) {
    self.window = [[OverlayWindow alloc] initWithContentRect:f styleMask:NSWindowStyleMaskBorderless
                                                      backing:NSBackingStoreBuffered defer:NO];
    self.window.opaque = NO;
    self.window.backgroundColor = NSColor.clearColor;
    self.window.hasShadow = NO;
    self.window.ignoresMouseEvents = YES;
    self.window.level = NSScreenSaverWindowLevel;
    self.window.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces |
                                     NSWindowCollectionBehaviorStationary |
                                     NSWindowCollectionBehaviorFullScreenAuxiliary |
                                     NSWindowCollectionBehaviorIgnoresCycle;
    self.view = [[PointerView alloc] initWithFrame:NSMakeRect(0, 0, f.size.width, f.size.height)];
    self.view.wantsLayer = YES;
    self.window.contentView = self.view;
    [self watchUser];
  }
  self.shownAt = NSProcessInfo.processInfo.systemUptime;
  self.view.caption = caption;
  [self.window setFrame:f display:NO];
  // Global top-left points → this screen's flipped view space.
  self.view.target = NSMakeRect(x - f.origin.x, y - (primaryH - NSMaxY(f)), w, h);
  self.view.text = [m[@"text"] isKindOfClass:NSString.class] ? m[@"text"] : nil;
  [self.view setNeedsDisplay:YES];
  [self.view displayIfNeeded];
  [self.window orderFrontRegardless];

  // A small nudge toward the target; runs on the render server, not here.
  CALayer *layer = self.view.layer;
  [layer removeAllAnimations];
  for (NSString *axis in caption ? @[] : @[ @"x", @"y" ]) {
    CGFloat d = [axis isEqualToString:@"x"] ? self.view.dir.dx : self.view.dir.dy;
    CABasicAnimation *an = [CABasicAnimation animationWithKeyPath:[@"transform.translation." stringByAppendingString:axis]];
    an.fromValue = @(-d * kBounce);
    an.toValue = @0;
    an.duration = 0.5;
    an.autoreverses = YES;
    an.repeatCount = HUGE_VALF;
    an.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut];
    [layer addAnimation:an forKey:axis];
  }

  NSUInteger gen = ++self.generation;
  double ms = [m[@"ms"] doubleValue];
  if (ms > 0) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(ms * NSEC_PER_MSEC)), dispatch_get_main_queue(), ^{
      if (self.generation == gen) [self hide];
    });
  }
}

- (void)handleLine:(NSData *)line {
  NSDictionary *m = [NSJSONSerialization JSONObjectWithData:line options:0 error:nil];
  if (![m isKindOfClass:NSDictionary.class]) return;
  if ([m[@"cmd"] isEqual:@"show"]) [self show:m];
  else if ([m[@"cmd"] isEqual:@"hide"]) [self hide];
  else if ([m[@"cmd"] isEqual:@"cursor"]) [self cursor:[m[@"ms"] doubleValue]];
}
@end

int main(void) {
  @autoreleasepool {
    NSApplication *app = [NSApplication sharedApplication];
    [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
    Controller *c = [Controller new];
    NSMutableData *buf = [NSMutableData data];
    dispatch_source_t src = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, STDIN_FILENO, 0, dispatch_get_main_queue());
    dispatch_source_set_event_handler(src, ^{
      char chunk[4096];
      ssize_t n = read(STDIN_FILENO, chunk, sizeof chunk);
      if (n <= 0) exit(0);
      [buf appendBytes:chunk length:(NSUInteger)n];
      for (;;) {
        const char *bytes = buf.bytes;
        const char *nl = memchr(bytes, '\n', buf.length);
        if (!nl) break;
        NSUInteger len = (NSUInteger)(nl - bytes);
        [c handleLine:[buf subdataWithRange:NSMakeRange(0, len)]];
        [buf replaceBytesInRange:NSMakeRange(0, len + 1) withBytes:NULL length:0];
      }
    });
    dispatch_resume(src);
    [app run];
  }
  return 0;
}
