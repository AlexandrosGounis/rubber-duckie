/**
 * Native glass addon for macOS.
 *
 * Configures the NSWindow with a toolbar (triggering Tahoe's unified style),
 * then creates:
 * 1. A full-window NSGlassEffectView (Tahoe+) / NSVisualEffectView (fallback)
 * 2. A positioned sidebar glass view layered on top for extra depth
 */
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <napi.h>
#import <objc/runtime.h>
#include <cstring>

// Check at runtime if NSGlassEffectView is available (macOS 26+)
static Class getGlassEffectViewClass() {
    return NSClassFromString(@"NSGlassEffectView");
}

// ── Resize observer ──────────────────────────────────────────────

@interface GlassResizeObserver : NSObject
@property (nonatomic, weak) NSView *glassView;
@property (nonatomic) NSRect insets; // x=left, y=bottom, width=right-inset, height=top-inset
@property (nonatomic) BOOL fullWindow;
@property (nonatomic) CGFloat fixedWidth;
// Full-window mode only: transparent strip on the left with NO glass (used
// by the buddy HUD so the duck mascot floats outside the glass card).
@property (nonatomic) CGFloat leftInset;
@end

@implementation GlassResizeObserver

- (void)onWindowResize:(NSNotification *)notification {
    if (!self.glassView || !self.glassView.superview) return;

    NSView *contentView = self.glassView.superview;
    CGFloat w = contentView.bounds.size.width;
    CGFloat h = contentView.bounds.size.height;

    NSRect newFrame;
    if (self.fullWindow) {
        newFrame = NSMakeRect(self.leftInset, 0, w - self.leftInset, h);
    } else {
        newFrame = NSMakeRect(
            self.insets.origin.x,
            self.insets.origin.y,
            self.fixedWidth,
            h - self.insets.origin.y - self.insets.size.height
        );
    }
    [self.glassView setFrame:newFrame];
}

@end

static NSMutableArray *observers = nil;

static NSView *createGlassView(NSRect frame) {
    NSView *glassView = nil;
    Class glassClass = getGlassEffectViewClass();

    if (glassClass) {
        glassView = [[glassClass alloc] initWithFrame:frame];
    } else {
        NSVisualEffectView *veView = [[NSVisualEffectView alloc] initWithFrame:frame];
        [veView setMaterial:NSVisualEffectMaterialUnderWindowBackground];
        [veView setBlendingMode:NSVisualEffectBlendingModeBehindWindow];
        [veView setState:NSVisualEffectStateActive];
        glassView = veView;
    }

    [glassView setWantsLayer:YES];
    return glassView;
}

static void addResizeObserver(NSView *glassView, NSWindow *window, BOOL fullWindow,
                               CGFloat fixedWidth, CGFloat insetX, CGFloat insetY,
                               CGFloat leftInset) {
    if (!observers) {
        observers = [[NSMutableArray alloc] init];
    }

    GlassResizeObserver *observer = [[GlassResizeObserver alloc] init];
    observer.glassView = glassView;
    observer.fullWindow = fullWindow;
    observer.fixedWidth = fixedWidth;
    observer.insets = NSMakeRect(insetX, insetY, 0, insetY);
    observer.leftInset = leftInset;
    [observers addObject:observer];

    [[NSNotificationCenter defaultCenter]
        addObserver:observer
           selector:@selector(onWindowResize:)
               name:NSWindowDidResizeNotification
             object:window];
}

// ── Configure window for Tahoe toolbar style ─────────────────────
//
// The empty NSToolbar is required to trigger macOS's Tahoe unified-toolbar
// window chrome (and with it, the rounded window corners). We briefly removed
// it thinking it was swallowing mouse events in the top strip, but the
// actual drag-region bug turned out to be in React (closed overlays with
// `-webkit-app-region: no-drag` sitting over the whole window). Toolbar
// restored here — keep it.
static void configureWindowStyle(NSWindow *window) {
    [window setTitlebarAppearsTransparent:YES];
    [window setTitleVisibility:NSWindowTitleHidden];
    window.styleMask |= NSWindowStyleMaskFullSizeContentView;

    if (@available(macOS 11.0, *)) {
        [window setToolbarStyle:NSWindowToolbarStyleUnified];
    }

    NSToolbar *toolbar = [[NSToolbar alloc] initWithIdentifier:@"nousToolbar"];
    [toolbar setDisplayMode:NSToolbarDisplayModeIconOnly];
    [toolbar setAllowsUserCustomization:NO];
    [toolbar setAutosavesConfiguration:NO];

    if (@available(macOS 15.0, *)) {
        [toolbar setAllowsDisplayModeCustomization:NO];
    }

    [window setToolbar:toolbar];

    // Native drag fallback — harmless safety net in case any gap slips
    // through Chromium's -webkit-app-region pipeline.
    [window setMovableByWindowBackground:YES];
    [window setMovable:YES];

    // Make window background clear so glass shows through
    [window setBackgroundColor:[NSColor clearColor]];
    [window setOpaque:NO];
}

// ── Main API ─────────────────────────────────────────────────────

static Napi::Value AddSidebarView(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();

    if (info.Length() < 2 || !info[0].IsBuffer() || !info[1].IsObject()) {
        Napi::TypeError::New(env, "Expected (Buffer handle, Object options)")
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    auto buf = info[0].As<Napi::Buffer<void *>>();
    NSView *__unsafe_unretained rootView;
    std::memcpy(&rootView, buf.Data(), sizeof(NSView *));

    if (!rootView) {
        Napi::Error::New(env, "Invalid native window handle").ThrowAsJavaScriptException();
        return env.Null();
    }

    NSWindow *window = [rootView window];
    if (!window) {
        Napi::Error::New(env, "Could not get NSWindow").ThrowAsJavaScriptException();
        return env.Null();
    }

    // Configure the window for Tahoe toolbar style + transparency
    configureWindowStyle(window);

    NSView *contentView = [window contentView];

    auto opts = info[1].As<Napi::Object>();
    CGFloat sidebarWidth = opts.Has("width") ? opts.Get("width").As<Napi::Number>().DoubleValue() : 220.0;
    CGFloat inset = opts.Has("inset") ? opts.Get("inset").As<Napi::Number>().DoubleValue() : 8.0;
    CGFloat cornerRadius = opts.Has("cornerRadius") ? opts.Get("cornerRadius").As<Napi::Number>().DoubleValue() : 20.0;

    CGFloat contentWidth = contentView.bounds.size.width;
    CGFloat contentHeight = contentView.bounds.size.height;

    // 1. Full-window glass (behind everything)
    NSRect fullFrame = NSMakeRect(0, 0, contentWidth, contentHeight);
    NSView *fullGlass = createGlassView(fullFrame);
    [contentView addSubview:fullGlass positioned:NSWindowBelow relativeTo:nil];
    addResizeObserver(fullGlass, window, YES, 0, 0, 0, 0);

    // 2. Sidebar glass (layered on top of full glass for depth)
    NSRect sidebarFrame = NSMakeRect(inset, inset, sidebarWidth, contentHeight - (inset * 2));
    NSView *sidebarGlass = createGlassView(sidebarFrame);
    sidebarGlass.layer.cornerRadius = cornerRadius;
    sidebarGlass.layer.masksToBounds = YES;

    if ([sidebarGlass.layer respondsToSelector:@selector(setCornerCurve:)]) {
        sidebarGlass.layer.cornerCurve = kCACornerCurveContinuous;
    }

    [contentView addSubview:sidebarGlass positioned:NSWindowBelow relativeTo:nil];
    addResizeObserver(sidebarGlass, window, NO, sidebarWidth, inset, inset, 0);

    return Napi::Number::New(env, 0);
}

// ── Glass panel (small floating HUD windows) ─────────────────────
//
// Unlike AddSidebarView this does NOT install a toolbar or touch the title
// bar — it just clears the window background and fills it with ONE rounded
// glass view, producing a Spotlight-like floating liquid-glass panel.
// Returns true when the real NSGlassEffectView (Tahoe liquid glass) is in
// use, false when the NSVisualEffectView fallback was used — the caller can
// keep a CSS backdrop as a last resort when false.
static Napi::Value AddGlassPanel(const Napi::CallbackInfo &info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsBuffer()) {
        Napi::TypeError::New(env, "Expected (Buffer handle, Object options?)")
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    auto buf = info[0].As<Napi::Buffer<void *>>();
    NSView *__unsafe_unretained rootView;
    std::memcpy(&rootView, buf.Data(), sizeof(NSView *));

    if (!rootView) {
        Napi::Error::New(env, "Invalid native window handle").ThrowAsJavaScriptException();
        return env.Null();
    }

    NSWindow *window = [rootView window];
    if (!window) {
        Napi::Error::New(env, "Could not get NSWindow").ThrowAsJavaScriptException();
        return env.Null();
    }

    CGFloat cornerRadius = 26.0;
    bool clearStyle = true;
    CGFloat insetLeft = 0.0;
    if (info.Length() > 1 && info[1].IsObject()) {
        auto opts = info[1].As<Napi::Object>();
        if (opts.Has("cornerRadius")) {
            cornerRadius = opts.Get("cornerRadius").As<Napi::Number>().DoubleValue();
        }
        if (opts.Has("clear")) {
            clearStyle = opts.Get("clear").As<Napi::Boolean>().Value();
        }
        if (opts.Has("insetLeft")) {
            insetLeft = opts.Get("insetLeft").As<Napi::Number>().DoubleValue();
        }
    }

    [window setBackgroundColor:[NSColor clearColor]];
    [window setOpaque:NO];
    [window setHasShadow:YES];

    NSView *contentView = [window contentView];
    NSRect glassFrame = NSMakeRect(insetLeft, 0,
                                   contentView.bounds.size.width - insetLeft,
                                   contentView.bounds.size.height);
    NSView *glass = createGlassView(glassFrame);
    glass.layer.cornerRadius = cornerRadius;
    glass.layer.masksToBounds = YES;
    if ([glass.layer respondsToSelector:@selector(setCornerCurve:)]) {
        glass.layer.cornerCurve = kCACornerCurveContinuous;
    }

#if defined(MAC_OS_VERSION_26_0) && MAC_OS_X_VERSION_MAX_ALLOWED >= MAC_OS_VERSION_26_0
    // NSGlassEffectView shapes the glass material itself through its own
    // cornerRadius (the layer radius only clips), and Clear is the maximally
    // transparent liquid-glass variant.
    if (@available(macOS 26.0, *)) {
        if ([glass isKindOfClass:[NSGlassEffectView class]]) {
            NSGlassEffectView *gev = (NSGlassEffectView *)glass;
            gev.cornerRadius = cornerRadius;
            if (clearStyle) gev.style = NSGlassEffectViewStyleClear;
        }
    }
#else
    // Older SDK: reach the same properties dynamically.
    if ([glass respondsToSelector:@selector(setCornerRadius:)]) {
        @try {
            [glass setValue:@(cornerRadius) forKey:@"cornerRadius"];
            if (clearStyle && [glass respondsToSelector:@selector(setStyle:)]) {
                [glass setValue:@(1) forKey:@"style"]; // NSGlassEffectViewStyleClear
            }
        } @catch (NSException *e) {
            // fallback: layer radius alone still clips correctly
        }
    }
#endif

    // Pre-Tahoe fallback: HUDWindow is the most translucent material.
    if ([glass isKindOfClass:[NSVisualEffectView class]]) {
        [(NSVisualEffectView *)glass setMaterial:NSVisualEffectMaterialHUDWindow];
    }

    [contentView addSubview:glass positioned:NSWindowBelow relativeTo:nil];
    addResizeObserver(glass, window, YES, 0, 0, 0, insetLeft);
    [window invalidateShadow];

    return Napi::Boolean::New(env, getGlassEffectViewClass() != nil);
}

static Napi::Value IsGlassSupported(const Napi::CallbackInfo &info) {
    return Napi::Boolean::New(info.Env(), getGlassEffectViewClass() != nil);
}

static Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("addSidebarView", Napi::Function::New(env, AddSidebarView));
    exports.Set("addGlassPanel", Napi::Function::New(env, AddGlassPanel));
    exports.Set("isGlassSupported", Napi::Function::New(env, IsGlassSupported));
    return exports;
}

NODE_API_MODULE(glass_sidebar, Init)
