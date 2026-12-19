// The window's own chrome, for `@sveltynx/kit/app-kit`: a source-list sidebar in an
// NSSplitViewController and a unified NSToolbar. The page declares them with zero-size elements;
// the window, not the page, draws them, so they get the sidebar material, the traffic lights over
// the sidebar, the toggle button, full-height resizing and the keyboard behavior of AppKit.
#import <AppKit/AppKit.h>
#import <objc/runtime.h>

#include <lynx/registration.h>
#include <lynx_native_view.h>
#include <string>
#include "overlay-view.h"

using sveltynx::desktop::OnMain;

namespace {
NSString* Text(const lynx::pub::LynxValue& attrs, const char* key) {
    if (!attrs.HasProperty(key)) return nil;
    const std::string value = attrs.GetProperty(key).StdString();
    return [NSString stringWithUTF8String:value.c_str()] ?: @"";
}

id DecodeJSON(NSString* text) {
    NSData* data = [text dataUsingEncoding:NSUTF8StringEncoding];
    return data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
}

NSString* StringField(id object, NSString* key) {
    if (![object isKindOfClass:NSDictionary.class]) return nil;
    id value = object[key];
    return [value isKindOfClass:NSString.class] ? value : nil;
}

BOOL BoolField(id object, NSString* key) {
    if (![object isKindOfClass:NSDictionary.class]) return NO;
    id value = object[key];
    return [value isKindOfClass:NSNumber.class] && [value boolValue];
}

NSImage* Symbol(NSString* name, NSString* label) {
    return name.length ? [NSImage imageWithSystemSymbolName:name accessibilityDescription:label] : nil;
}
}  // namespace

#pragma mark - Model

@interface SveltynxSidebarRow : NSObject
@property(nonatomic, copy) NSString* identifier;
@property(nonatomic, copy) NSString* label;
@property(nonatomic, copy) NSString* symbol;
@property(nonatomic, copy) NSString* badge;
@property(nonatomic) BOOL group;
@property(nonatomic, copy) NSArray<SveltynxSidebarRow*>* children;
@end

@implementation SveltynxSidebarRow
@end

@interface SveltynxToolbarEntry : NSObject
@property(nonatomic, weak) id owner;
@property(nonatomic, copy) NSArray* items;
@property(nonatomic, copy) NSString* title;
@property(nonatomic, copy) NSString* subtitle;
@property(nonatomic, copy) void (^handler)(NSString*);
@end

@implementation SveltynxToolbarEntry
@end

@interface SveltynxFlippedView : NSView
@end

@implementation SveltynxFlippedView
- (BOOL)isFlipped { return YES; }
@end

// Keeps the Lynx view in the content pane below the toolbar, and lays the page out at the pane's
// size. Lynxtron puts its view at the origin and sizes it to the whole window when the window
// resizes, so the view sits in a host below the toolbar, and the pane puts its size back.
@interface SveltynxContentView : SveltynxFlippedView
@property(nonatomic, strong) NSView* page;
@property(nonatomic) lynx_view_t* lynx;
@end

@implementation SveltynxContentView {
    SveltynxFlippedView* host_;
    BOOL fitting_;
}

- (void)setPage:(NSView*)page {
    if (_page) [NSNotificationCenter.defaultCenter removeObserver:self name:NSViewFrameDidChangeNotification object:_page];
    _page = page;
    if (!host_) {
        // The page is see-through where the app paints nothing, and the window's own background
        // went with Lynxtron's content view, so the pane has the system's window material.
        NSVisualEffectView* backdrop = [[NSVisualEffectView alloc] initWithFrame:self.bounds];
        backdrop.material = NSVisualEffectMaterialWindowBackground;
        backdrop.blendingMode = NSVisualEffectBlendingModeBehindWindow;
        backdrop.state = NSVisualEffectStateFollowsWindowActiveState;
        backdrop.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        [self addSubview:backdrop];
        host_ = [SveltynxFlippedView new];
        [self addSubview:host_];
    }
    [page removeFromSuperview];
    page.translatesAutoresizingMaskIntoConstraints = YES;
    [host_ addSubview:page];
    page.postsFrameChangedNotifications = YES;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(pageMoved:)
        name:NSViewFrameDidChangeNotification object:page];
}

- (void)dealloc { [NSNotificationCenter.defaultCenter removeObserver:self]; }

// Lynxtron destroys the Lynx view when the window closes, and AppKit still lays the window out once
// more after that, so the view is let go of as the window starts to close.
- (void)viewDidMoveToWindow {
    [super viewDidMoveToWindow];
    NSNotificationCenter* center = NSNotificationCenter.defaultCenter;
    [center removeObserver:self name:NSWindowWillCloseNotification object:nil];
    if (self.window)
        [center addObserver:self selector:@selector(windowWillClose:) name:NSWindowWillCloseNotification object:self.window];
}

- (void)windowWillClose:(NSNotification*)notification {
    self.lynx = nullptr;
}

- (void)pageMoved:(NSNotification*)notification {
    if (fitting_ || NSEqualRects(self.page.frame, host_.bounds)) return;
    // Not now: Lynxtron is in the middle of its own resize.
    dispatch_async(dispatch_get_main_queue(), ^{ [self fit]; });
}

- (void)fit {
    const CGFloat top = self.safeAreaInsets.top;
    const NSRect frame = NSMakeRect(0, top, NSWidth(self.bounds), MAX(0, NSHeight(self.bounds) - top));
    if (!self.page || NSIsEmptyRect(frame)) return;
    fitting_ = YES;
    if (!NSEqualRects(host_.frame, frame)) host_.frame = frame;
    if (!NSEqualRects(self.page.frame, host_.bounds)) {
        self.page.frame = host_.bounds;
        if (self.lynx && self.window) lynx_view_set_viewport(self.lynx, NSWidth(frame), 1, NSHeight(frame), 1);
    }
    fitting_ = NO;
}

- (void)layout {
    [super layout];
    [self fit];
}
@end

@interface SveltynxWindowChrome : NSObject <NSOutlineViewDataSource, NSOutlineViewDelegate, NSToolbarDelegate>
+ (instancetype)chromeForPage:(NSView*)page lynx:(lynx_view_t*)lynx;
- (void)setSidebar:(NSArray<SveltynxSidebarRow*>*)rows selected:(NSString*)selected
           handler:(void (^)(NSString*))handler owner:(id)owner;
- (void)removeSidebarOwner:(id)owner;
- (void)setToolbar:(NSArray*)items title:(NSString*)title subtitle:(NSString*)subtitle
           handler:(void (^)(NSString*))handler owner:(id)owner;
- (void)removeToolbarOwner:(id)owner;
- (void)setTabs:(NSArray*)tabs selected:(NSString*)selected handler:(void (^)(NSString*))handler owner:(id)owner;
- (void)removeTabsOwner:(id)owner;
@end

static char chromeKey;
static NSString* const tabsIdentifier = @"dev.sveltynx.tabs";

@implementation SveltynxWindowChrome {
    __weak NSWindow* window_;
    NSView* page_;
    lynx_view_t* lynx_;
    NSSplitViewController* split_;
    NSSplitViewItem* sidebarItem_;
    NSOutlineView* outline_;
    NSToolbar* toolbar_;
    NSArray<SveltynxSidebarRow*>* rows_;
    NSString* selected_;
    NSArray* toolbarItems_;
    NSArray* shownItems_;
    void (^sidebarHandler_)(NSString*);
    void (^toolbarHandler_)(NSString*);
    void (^tabsHandler_)(NSString*);
    NSArray* tabs_;
    NSString* selectedTab_;
    __weak id tabsOwner_;
    __weak NSToolbarItemGroup* tabsItem_;
    __weak id sidebarOwner_;
    NSMutableArray<SveltynxToolbarEntry*>* toolbars_;
    BOOL updating_;
    NSString* originalTitle_;
}

+ (instancetype)chromeForPage:(NSView*)page lynx:(lynx_view_t*)lynx {
    NSWindow* window = page.window;
    if (!window) return nil;
    SveltynxWindowChrome* chrome = objc_getAssociatedObject(window, &chromeKey);
    if (!chrome) {
        chrome = [SveltynxWindowChrome new];
        chrome->window_ = window;
        chrome->page_ = page;
        chrome->lynx_ = lynx;
        chrome->originalTitle_ = window.title;
        chrome->toolbars_ = [NSMutableArray array];
        objc_setAssociatedObject(window, &chromeKey, chrome, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
    }
    return chrome;
}

#pragma mark Toolbar

- (void)ensureToolbar {
    NSWindow* window = window_;
    if (toolbar_ || !window) return;
    toolbar_ = [[NSToolbar alloc] initWithIdentifier:@"dev.sveltynx.window"];
    toolbar_.delegate = self;
    toolbar_.displayMode = NSToolbarDisplayModeIconOnly;
    toolbar_.allowsUserCustomization = NO;
    window.toolbarStyle = NSWindowToolbarStyleUnified;
    window.toolbar = toolbar_;
}

- (NSArray<NSToolbarItemIdentifier>*)identifiers {
    NSMutableArray* identifiers = [NSMutableArray array];
    if (split_ && !sidebarItem_.isCollapsed) {
        [identifiers addObject:NSToolbarToggleSidebarItemIdentifier];
        [identifiers addObject:NSToolbarSidebarTrackingSeparatorItemIdentifier];
    } else if (split_) {
        [identifiers addObject:NSToolbarToggleSidebarItemIdentifier];
    }
    [identifiers addObject:NSToolbarFlexibleSpaceItemIdentifier];
    if (tabs_.count) {
        [identifiers addObject:tabsIdentifier];
        [identifiers addObject:NSToolbarFlexibleSpaceItemIdentifier];
    }
    for (id item in toolbarItems_) {
        NSString* identifier = StringField(item, @"id");
        if (identifier) [identifiers addObject:[@"item:" stringByAppendingString:identifier]];
    }
    return identifiers;
}

- (void)reloadToolbar {
    if (!toolbar_) return;
    while (toolbar_.items.count) [toolbar_ removeItemAtIndex:0];
    NSArray* identifiers = [self identifiers];
    if (@available(macOS 13.0, *)) {
        toolbar_.centeredItemIdentifiers = tabs_.count ? [NSSet setWithObject:tabsIdentifier] : [NSSet set];
    }
    for (NSUInteger index = 0; index < identifiers.count; index++) {
        [toolbar_ insertItemWithItemIdentifier:identifiers[index] atIndex:index];
    }
}

- (NSArray<NSToolbarItemIdentifier>*)toolbarAllowedItemIdentifiers:(NSToolbar*)toolbar {
    return [self identifiers];
}

- (NSArray<NSToolbarItemIdentifier>*)toolbarDefaultItemIdentifiers:(NSToolbar*)toolbar {
    return [self identifiers];
}

- (NSToolbarItem*)toolbar:(NSToolbar*)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)identifier
    willBeInsertedIntoToolbar:(BOOL)flag {
    if ([identifier isEqualToString:tabsIdentifier]) return [self makeTabs];
    if (![identifier hasPrefix:@"item:"]) return nil;
    NSString* key = [identifier substringFromIndex:5];
    NSDictionary* description = nil;
    for (id item in toolbarItems_) {
        if ([StringField(item, @"id") isEqualToString:key]) description = item;
    }
    if (!description) return nil;
    NSString* label = StringField(description, @"label") ?: @"";
    NSImage* image = Symbol(StringField(description, @"symbol"), label);
    NSArray* entries = [description[@"menu"] isKindOfClass:NSArray.class] ? description[@"menu"] : nil;
    NSToolbarItem* item;
    if (entries.count) {
        NSMenuToolbarItem* menuItem = [[NSMenuToolbarItem alloc] initWithItemIdentifier:identifier];
        NSMenu* menu = [[NSMenu alloc] initWithTitle:label];
        for (id entry in entries) {
            NSString* entryId = StringField(entry, @"id");
            NSMenuItem* row = [[NSMenuItem alloc] initWithTitle:StringField(entry, @"label") ?: @""
                                                         action:@selector(menuChosen:) keyEquivalent:@""];
            row.target = self;
            row.representedObject = entryId;
            row.image = Symbol(StringField(entry, @"symbol"), row.title);
            row.enabled = !BoolField(entry, @"disabled");
            [menu addItem:row];
        }
        menuItem.menu = menu;
        menuItem.showsIndicator = YES;
        item = menuItem;
    } else {
        item = [[NSToolbarItem alloc] initWithItemIdentifier:identifier];
        item.target = self;
        item.action = @selector(toolbarPressed:);
    }
    item.label = label;
    item.paletteLabel = label;
    item.toolTip = label;
    item.bordered = YES;
    if (image) item.image = image;
    else item.title = label;
    item.enabled = !BoolField(description, @"disabled");
    if (!item.enabled) item.autovalidates = NO;
    return item;
}

- (NSToolbarItem*)makeTabs {
    NSMutableArray* labels = [NSMutableArray array];
    NSMutableArray* images = [NSMutableArray array];
    
    for (id tab in tabs_) {
        NSString* label = StringField(tab, @"label") ?: @"";
        [labels addObject:label];
        NSImage* image = Symbol(StringField(tab, @"symbol"), label);
        if (image) [images addObject:image];

    }
    // Words read better than symbols for a few tabs, as in Xcode's and Finder's own segmented views.
    NSToolbarItemGroup* group = [NSToolbarItemGroup groupWithItemIdentifier:tabsIdentifier titles:labels
        selectionMode:NSToolbarItemGroupSelectionModeSelectOne labels:labels target:self action:@selector(tabChosen:)];

    group.controlRepresentation = NSToolbarItemGroupControlRepresentationExpanded;
    group.label = @"View";
    tabsItem_ = group;
    [self selectTab];
    return group;
}

- (void)selectTab {
    NSToolbarItemGroup* group = tabsItem_;
    if (!group) return;
    NSUInteger index = [tabs_ indexOfObjectPassingTest:^BOOL(id tab, NSUInteger, BOOL*) {
        return [StringField(tab, @"id") isEqualToString:selectedTab_];
    }];
    group.selectedIndex = index == NSNotFound ? -1 : (NSInteger)index;
}

- (void)tabChosen:(NSToolbarItemGroup*)group {
    const NSInteger index = group.selectedIndex;
    if (index < 0 || index >= (NSInteger)tabs_.count) return;
    selectedTab_ = StringField(tabs_[index], @"id");
    if (tabsHandler_ && selectedTab_) tabsHandler_(selectedTab_);
}

- (void)setTabs:(NSArray*)tabs selected:(NSString*)selected handler:(void (^)(NSString*))handler owner:(id)owner {
    tabsOwner_ = owner;
    tabsHandler_ = handler;
    if (selected) selectedTab_ = selected;
    BOOL changed = tabs && ![tabs isEqualToArray:tabs_ ?: @[]];
    if (tabs) tabs_ = tabs;
    [self ensureToolbar];
    if (changed || !tabsItem_) [self reloadToolbar];
    else [self selectTab];
}

- (void)removeTabsOwner:(id)owner {
    if (tabsOwner_ != owner) return;
    tabsOwner_ = nil;
    tabsHandler_ = nil;
    tabs_ = @[];
    [self reloadToolbar];
}

- (void)toolbarPressed:(NSToolbarItem*)item {
    if (toolbarHandler_) toolbarHandler_([item.itemIdentifier substringFromIndex:5]);
}

- (void)menuChosen:(NSMenuItem*)item {
    if (toolbarHandler_ && item.representedObject) toolbarHandler_(item.representedObject);
}

// Toolbars stack: a page's NavigationBar covers the app's, and the app's returns when it goes.
- (void)setToolbar:(NSArray*)items title:(NSString*)title subtitle:(NSString*)subtitle
           handler:(void (^)(NSString*))handler owner:(id)owner {
    SveltynxToolbarEntry* entry = nil;
    for (SveltynxToolbarEntry* candidate in toolbars_) {
        if (candidate.owner == owner) entry = candidate;
    }
    if (!entry) {
        entry = [SveltynxToolbarEntry new];
        entry.owner = owner;
        [toolbars_ addObject:entry];
    }
    entry.items = items ?: @[];
    entry.title = title;
    entry.subtitle = subtitle;
    entry.handler = handler;
    [self applyToolbar];
}

- (void)removeToolbarOwner:(id)owner {
    NSIndexSet* gone = [toolbars_ indexesOfObjectsPassingTest:^BOOL(SveltynxToolbarEntry* entry, NSUInteger, BOOL*) {
        return entry.owner == owner || !entry.owner;
    }];
    if (!gone.count) return;
    [toolbars_ removeObjectsAtIndexes:gone];
    [self applyToolbar];
}

- (void)applyToolbar {
    SveltynxToolbarEntry* top = toolbars_.lastObject;
    toolbarItems_ = top.items ?: @[];
    toolbarHandler_ = top.handler;
    NSString* title = nil;
    NSString* subtitle = nil;
    for (SveltynxToolbarEntry* entry in toolbars_.reverseObjectEnumerator) {
        if (!title && entry.title.length) title = entry.title;
        if (!subtitle && entry.subtitle.length) subtitle = entry.subtitle;
    }
    NSWindow* window = window_;
    NSString* windowTitle = title ?: originalTitle_ ?: @"";
    if (![window.title isEqualToString:windowTitle]) window.title = windowTitle;
    if (![window.subtitle isEqualToString:subtitle ?: @""]) window.subtitle = subtitle ?: @"";
    // Lynxtron takes the title and the window's buttons away from a see-through window.
    if (window.titleVisibility != NSWindowTitleVisible) window.titleVisibility = NSWindowTitleVisible;
    for (NSWindowButton kind : {NSWindowCloseButton, NSWindowMiniaturizeButton, NSWindowZoomButton}) {
        NSButton* button = [window standardWindowButton:kind];
        if (button.hidden) button.hidden = NO;
    }
    [self ensureToolbar];
    // Rebuilding the toolbar lays the whole title bar out again, so only when its items change.
    if (shownItems_ && [shownItems_ isEqualToArray:toolbarItems_]) return;
    shownItems_ = toolbarItems_;
    [self reloadToolbar];
}

#pragma mark Sidebar

- (void)installSplit {
    NSWindow* window = window_;
    if (split_ || !window || !page_) return;
    const NSRect frame = window.frame;

    outline_ = [NSOutlineView new];
    NSTableColumn* column = [[NSTableColumn alloc] initWithIdentifier:@"sidebar"];
    [outline_ addTableColumn:column];
    outline_.outlineTableColumn = column;
    outline_.headerView = nil;
    outline_.style = NSTableViewStyleSourceList;
    outline_.floatsGroupRows = NO;
    outline_.rowSizeStyle = NSTableViewRowSizeStyleDefault;
    outline_.allowsEmptySelection = YES;
    outline_.dataSource = self;
    outline_.delegate = self;
    outline_.accessibilityLabel = @"Sidebar";
    outline_.columnAutoresizingStyle = NSTableViewUniformColumnAutoresizingStyle;

    NSScrollView* scroll = [NSScrollView new];
    scroll.documentView = outline_;
    scroll.drawsBackground = NO;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;

    NSViewController* sidebar = [NSViewController new];
    sidebar.view = scroll;
    sidebarItem_ = [NSSplitViewItem sidebarWithViewController:sidebar];
    sidebarItem_.minimumThickness = 180;
    sidebarItem_.maximumThickness = 320;
    sidebarItem_.canCollapse = YES;
    sidebarItem_.allowsFullHeightLayout = YES;
    [sidebarItem_ addObserver:self forKeyPath:@"collapsed" options:0 context:nil];

    SveltynxContentView* content = [SveltynxContentView new];
    content.page = page_;
    content.lynx = lynx_;
    NSViewController* detail = [NSViewController new];
    detail.view = content;
    NSSplitViewItem* detailItem = [NSSplitViewItem contentListWithViewController:detail];
    detailItem.minimumThickness = 360;
    detailItem.titlebarSeparatorStyle = NSTitlebarSeparatorStyleLine;

    split_ = [NSSplitViewController new];
    split_.splitView.vertical = YES;
    split_.splitView.dividerStyle = NSSplitViewDividerStyleThin;
    split_.splitView.autosaveName = @"dev.sveltynx.sidebar";
    split_.splitViewItems = @[sidebarItem_, detailItem];

    window.styleMask |= NSWindowStyleMaskFullSizeContentView;
    window.titlebarAppearsTransparent = NO;
    window.contentViewController = split_;
    [window setFrame:frame display:YES];
    [split_.splitView setPosition:220 ofDividerAtIndex:0];
    [self ensureToolbar];
    [self reloadToolbar];
}

- (void)observeValueForKeyPath:(NSString*)keyPath ofObject:(id)object
                        change:(NSDictionary*)change context:(void*)context {
    if (object == sidebarItem_) [self reloadToolbar];
}

- (void)setSidebar:(NSArray<SveltynxSidebarRow*>*)rows selected:(NSString*)selected
           handler:(void (^)(NSString*))handler owner:(id)owner {
    sidebarOwner_ = owner;
    sidebarHandler_ = handler;
    [self installSplit];
    if (!split_) return;
    if (sidebarItem_.isCollapsed && rows_.count == 0) sidebarItem_.collapsed = NO;
    updating_ = YES;
    if (rows) {
        rows_ = rows;
        [outline_ reloadData];
        for (SveltynxSidebarRow* row in rows_) {
            if (row.group) [outline_ expandItem:row];
        }
    }
    if (selected) selected_ = selected;
    [self selectCurrent];
    updating_ = NO;
}

- (SveltynxSidebarRow*)rowFor:(NSString*)identifier in:(NSArray<SveltynxSidebarRow*>*)rows {
    for (SveltynxSidebarRow* row in rows) {
        if (!row.group && [row.identifier isEqualToString:identifier]) return row;
        SveltynxSidebarRow* child = [self rowFor:identifier in:row.children];
        if (child) return child;
    }
    return nil;
}

- (void)selectCurrent {
    SveltynxSidebarRow* row = selected_ ? [self rowFor:selected_ in:rows_] : nil;
    const NSInteger index = row ? [outline_ rowForItem:row] : -1;
    if (index >= 0) [outline_ selectRowIndexes:[NSIndexSet indexSetWithIndex:index] byExtendingSelection:NO];
    else [outline_ deselectAll:nil];
}

- (void)removeSidebarOwner:(id)owner {
    if (sidebarOwner_ != owner || !split_) return;
    sidebarOwner_ = nil;
    sidebarHandler_ = nil;
    rows_ = @[];
    [outline_ reloadData];
    sidebarItem_.collapsed = YES;
}

- (NSInteger)outlineView:(NSOutlineView*)outlineView numberOfChildrenOfItem:(id)item {
    return item ? [(SveltynxSidebarRow*)item children].count : rows_.count;
}

- (id)outlineView:(NSOutlineView*)outlineView child:(NSInteger)index ofItem:(id)item {
    return item ? [(SveltynxSidebarRow*)item children][index] : rows_[index];
}

- (BOOL)outlineView:(NSOutlineView*)outlineView isItemExpandable:(id)item {
    return [(SveltynxSidebarRow*)item children].count > 0;
}

- (BOOL)outlineView:(NSOutlineView*)outlineView isGroupItem:(id)item {
    return [(SveltynxSidebarRow*)item group];
}

- (BOOL)outlineView:(NSOutlineView*)outlineView shouldSelectItem:(id)item {
    return ![(SveltynxSidebarRow*)item group];
}

- (BOOL)outlineView:(NSOutlineView*)outlineView shouldShowOutlineCellForItem:(id)item {
    return ![(SveltynxSidebarRow*)item group];
}

- (NSView*)outlineView:(NSOutlineView*)outlineView viewForTableColumn:(NSTableColumn*)column item:(id)item {
    SveltynxSidebarRow* row = item;
    if (row.group) {
        NSTableCellView* header = [outlineView makeViewWithIdentifier:@"header" owner:nil];
        if (!header) {
            header = [NSTableCellView new];
            header.identifier = @"header";
            NSTextField* text = [NSTextField labelWithString:@""];
            text.translatesAutoresizingMaskIntoConstraints = NO;
            [header addSubview:text];
            header.textField = text;
            [NSLayoutConstraint activateConstraints:@[
                [text.leadingAnchor constraintEqualToAnchor:header.leadingAnchor constant:2],
                [text.trailingAnchor constraintEqualToAnchor:header.trailingAnchor],
                [text.centerYAnchor constraintEqualToAnchor:header.centerYAnchor],
            ]];
        }
        header.textField.stringValue = row.label ?: @"";
        return header;
    }
    NSTableCellView* cell = [outlineView makeViewWithIdentifier:@"row" owner:nil];
    if (!cell) {
        cell = [NSTableCellView new];
        cell.identifier = @"row";
        NSImageView* image = [NSImageView new];
        NSTextField* text = [NSTextField labelWithString:@""];
        NSTextField* badge = [NSTextField labelWithString:@""];
        badge.identifier = @"badge";
        badge.textColor = NSColor.secondaryLabelColor;
        badge.font = [NSFont monospacedDigitSystemFontOfSize:NSFont.smallSystemFontSize weight:NSFontWeightRegular];
        text.lineBreakMode = NSLineBreakByTruncatingTail;
        for (NSView* view in @[image, text, badge]) {
            view.translatesAutoresizingMaskIntoConstraints = NO;
            [cell addSubview:view];
        }
        [text setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow
                                       forOrientation:NSLayoutConstraintOrientationHorizontal];
        cell.imageView = image;
        cell.textField = text;
        [NSLayoutConstraint activateConstraints:@[
            [image.leadingAnchor constraintEqualToAnchor:cell.leadingAnchor constant:2],
            [image.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
            [image.widthAnchor constraintEqualToConstant:18],
            [text.leadingAnchor constraintEqualToAnchor:image.trailingAnchor constant:6],
            [text.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
            [badge.leadingAnchor constraintGreaterThanOrEqualToAnchor:text.trailingAnchor constant:6],
            [badge.trailingAnchor constraintEqualToAnchor:cell.trailingAnchor constant:-4],
            [badge.centerYAnchor constraintEqualToAnchor:cell.centerYAnchor],
        ]];
    }
    cell.textField.stringValue = row.label ?: @"";
    cell.imageView.image = Symbol(row.symbol, row.label);
    for (NSView* view in cell.subviews) {
        if ([view.identifier isEqualToString:@"badge"]) [(NSTextField*)view setStringValue:row.badge ?: @""];
    }
    return cell;
}

- (void)outlineViewSelectionDidChange:(NSNotification*)notification {
    if (updating_) return;
    SveltynxSidebarRow* row = [outline_ itemAtRow:outline_.selectedRow];
    if (!row || row.group) return;
    selected_ = row.identifier;
    if (sidebarHandler_) sidebarHandler_(row.identifier);
}
@end

#pragma mark - Elements

namespace {
NSArray<SveltynxSidebarRow*>* ReadRows(id decoded, bool nested) {
    NSMutableArray* rows = [NSMutableArray array];
    if (![decoded isKindOfClass:NSArray.class]) return rows;
    for (id entry in decoded) {
        SveltynxSidebarRow* row = [SveltynxSidebarRow new];
        NSArray* children = [entry isKindOfClass:NSDictionary.class] &&
            [entry[@"items"] isKindOfClass:NSArray.class] ? entry[@"items"] : nil;
        if (children && !nested) {
            row.group = YES;
            row.label = StringField(entry, @"title") ?: @"";
            row.children = ReadRows(children, true);
        } else {
            row.identifier = StringField(entry, @"id");
            row.label = StringField(entry, @"label");
            if (!row.identifier || !row.label) continue;
            row.symbol = StringField(entry, @"symbol");
            row.badge = StringField(entry, @"badge");
            row.children = @[];
        }
        [rows addObject:row];
    }
    return rows;
}

}  // namespace

// Lets a block that runs later find out whether its element still exists.
@interface SveltynxElementLink : NSObject
@property(nonatomic) void* element;
@end

@implementation SveltynxElementLink
@end

namespace {
// Zero-size elements. They find their window through the Lynx view that holds them. They change the
// window on the next turn of the main queue: resizing the Lynx view inside one of Lynx's own tasks
// waits on its renderer, which waits on that task.
class WindowElement : public lynx::pub::LynxNativeView {
 public:
    explicit WindowElement(void* view) : view_(static_cast<lynx_view_t*>(view)) {
        OnMain(^{
            link_ = [SveltynxElementLink new];
            link_.element = this;
        });
    }

    // Where it sits in the page does not matter to the window, so a layout only installs it once.
    void OnLayoutChanged(float, float, float, float, float) override {
        if (!laid_out_) {
            laid_out_ = true;
            Schedule();
        }
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        Read(attrs);
        Schedule();
    }

    void OnDetach() override { OnMain(^{ Remove(); }); }

    // The page hides what is on a screen it has left, such as another tab or a screen under the top.
    void OnMethodInvoked(const char* method, const lynx::pub::LynxValue& params,
                         std::function<void(int, lynx::pub::LynxValue&&)> callback) override {
        if (std::string(method) != "setScrollGeometry") {
            callback(kMethodNotFound, lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsNullTag));
            return;
        }
        const bool hidden = params.HasProperty("hidden") && params.GetProperty("hidden").Bool();
        SveltynxElementLink* link = link_;
        dispatch_async(dispatch_get_main_queue(), ^{
            auto* element = static_cast<WindowElement*>(link.element);
            if (!element || element->hidden_ == hidden) return;
            element->hidden_ = hidden;
            if (hidden) {
                element->Remove();
            } else {
                element->restoring_ = true;
                element->Apply();
                element->restoring_ = false;
            }
        });
        callback(kSuccess, lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsNullTag));
    }

    void OnDestroy() override {
        OnMain(^{
            link_.element = nullptr;
            Remove();
            token_ = nil;
        });
    }

 protected:
    virtual void Read(const lynx::pub::LynxValue& attrs) = 0;
    virtual void Install(SveltynxWindowChrome* chrome) = 0;
    virtual void Uninstall(SveltynxWindowChrome* chrome) = 0;

    bool Alive() const { return link_.element != nullptr; }

    void Emit(const char* event, NSString* identifier) {
        lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
        detail.SetProperty("id", lynx::pub::LynxValue(identifier.UTF8String ?: ""));
        TriggerEvent(event, std::move(detail));
    }

    NSObject* token_ = [NSObject new];
    // Set while it comes back after being hidden, so what it had shown is put back.
    bool restoring_ = false;

 private:
    void Schedule() {
        SveltynxElementLink* link = link_;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (link.element) static_cast<WindowElement*>(link.element)->Apply();
        });
    }

    void Apply() {
        if (hidden_) return;
        NSView* page = (__bridge NSView*)lynx_view_get_native_window(view_);
        SveltynxWindowChrome* chrome = [SveltynxWindowChrome chromeForPage:page lynx:view_];
        if (!chrome) return;
        chrome_ = chrome;
        Install(chrome);
    }

    void Remove() {
        SveltynxWindowChrome* chrome = chrome_;
        if (chrome) Uninstall(chrome);
    }

    lynx_view_t* view_;
    bool hidden_ = false;
    bool laid_out_ = false;
    SveltynxElementLink* link_ = nil;
    __weak SveltynxWindowChrome* chrome_ = nil;
};

class Sidebar final : public WindowElement {
 public:
    using WindowElement::WindowElement;

 private:
    void Read(const lynx::pub::LynxValue& attrs) override {
        NSString* items = Text(attrs, "items");
        NSString* selected = Text(attrs, "selected");
        OnMain(^{
            if (items) pending_rows_ = ReadRows(DecodeJSON(items), false);
            if (selected) pending_selected_ = selected;
        });
    }

    void Install(SveltynxWindowChrome* chrome) override {
        auto* owner = this;
        if (pending_rows_) rows_ = pending_rows_;
        if (pending_selected_) selected_ = pending_selected_;
        [chrome setSidebar:pending_rows_ ?: (restoring_ ? rows_ : nil)
                  selected:pending_selected_ ?: (restoring_ ? selected_ : nil)
                   handler:^(NSString* identifier) { if (owner->Alive()) owner->Emit("select", identifier); }
                     owner:token_];
        pending_rows_ = nil;
        pending_selected_ = nil;
    }

    void Uninstall(SveltynxWindowChrome* chrome) override { [chrome removeSidebarOwner:token_]; }

    NSArray<SveltynxSidebarRow*>* pending_rows_ = nil;
    NSString* pending_selected_ = nil;
    NSArray<SveltynxSidebarRow*>* rows_ = nil;
    NSString* selected_ = nil;
};

class Toolbar final : public WindowElement {
 public:
    using WindowElement::WindowElement;

 private:
    void Read(const lynx::pub::LynxValue& attrs) override {
        NSString* items = Text(attrs, "items");
        NSString* title = Text(attrs, "title");
        NSString* subtitle = Text(attrs, "subtitle");
        OnMain(^{
            if (items) {
                id decoded = DecodeJSON(items);
                items_ = [decoded isKindOfClass:NSArray.class] ? decoded : @[];
            }
            if (title) title_ = title;
            if (subtitle) subtitle_ = subtitle;
        });
    }

    void Install(SveltynxWindowChrome* chrome) override {
        auto* owner = this;
        [chrome setToolbar:items_ title:title_ subtitle:subtitle_
                   handler:^(NSString* identifier) { if (owner->Alive()) owner->Emit("press", identifier); }
                     owner:token_];
    }

    void Uninstall(SveltynxWindowChrome* chrome) override { [chrome removeToolbarOwner:token_]; }

    NSArray* items_ = @[];
    NSString* title_ = nil;
    NSString* subtitle_ = nil;
};

class Tabs final : public WindowElement {
 public:
    using WindowElement::WindowElement;

 private:
    void Read(const lynx::pub::LynxValue& attrs) override {
        NSString* items = Text(attrs, "items");
        NSString* selected = Text(attrs, "selected");
        OnMain(^{
            if (items) {
                id decoded = DecodeJSON(items);
                pending_ = [decoded isKindOfClass:NSArray.class] ? decoded : @[];
            }
            if (selected) selected_ = selected;
        });
    }

    void Install(SveltynxWindowChrome* chrome) override {
        auto* owner = this;
        // The items are kept, as the tabs go when their screen is left and come back with it.
        [chrome setTabs:pending_ selected:selected_
                handler:^(NSString* identifier) { if (owner->Alive()) owner->Emit("select", identifier); }
                  owner:token_];
    }

    void Uninstall(SveltynxWindowChrome* chrome) override { [chrome removeTabsOwner:token_]; }

    NSArray* pending_ = nil;
    NSString* selected_ = nil;
};

lynx_native_view_t* CreateWindowTabs(void* view) { return (new Tabs(view))->native_view(); }
lynx_native_view_t* CreateWindowSidebar(void* view) { return (new Sidebar(view))->native_view(); }
lynx_native_view_t* CreateWindowToolbar(void* view) { return (new Toolbar(view))->native_view(); }
}  // namespace

LYNX_REGISTER_ELEMENT("SveltynxAppKitSidebar", "native-appkit-sidebar", CreateWindowSidebar, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitTabs", "native-appkit-toolbar-tabs", CreateWindowTabs, false, nullptr)
LYNX_REGISTER_ELEMENT("SveltynxAppKitToolbar", "native-appkit-toolbar", CreateWindowToolbar, false, nullptr)
