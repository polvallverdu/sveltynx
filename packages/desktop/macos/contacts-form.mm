#include "contacts-form.h"
#include "window-request.h"

using sveltynx::desktop::StringOption;
using sveltynx::desktop::contacts::FormSave;

@interface SveltynxContactFormDocument : NSView
@end
@implementation SveltynxContactFormDocument
- (BOOL)isFlipped { return YES; }
@end

@interface SveltynxContactForm : NSWindowController
@property(nonatomic, weak) NSWindow* parent;
@property(nonatomic) NSDictionary* contact;
@property(nonatomic) NSDictionary* options;
@property(nonatomic) BOOL creating;
@property(nonatomic) BOOL editing;
@property(nonatomic) BOOL saving;
@property(nonatomic, copy) FormSave save;
@property(nonatomic, copy) void (^complete)(void);
@property(nonatomic) id closingObserver;
@property(nonatomic) NSStackView* fields;
@property(nonatomic) NSView* formDocument;
@property(nonatomic) NSTextField* errorLabel;
@property(nonatomic) NSButton* saveButton;
@property(nonatomic) NSButton* cancelButton;
@property(nonatomic) NSPopUpButton* type;
@property(nonatomic) NSMutableDictionary<NSString*, NSTextField*>* inputs;
@property(nonatomic) NSMutableDictionary<NSString*, NSMutableArray<NSDictionary*>*>* lists;
@property(nonatomic) NSMutableDictionary<NSString*, NSStackView*>* sections;
- (void)present;
@end

namespace {
constexpr CGFloat FieldWidth = 380;
constexpr CGFloat ContentWidth = 525;

NSStackView* Stack(NSArray<NSView*>* views, NSUserInterfaceLayoutOrientation orientation) {
    NSStackView* stack = [NSStackView stackViewWithViews:views];
    stack.orientation = orientation;
    stack.spacing = 8;
    return stack;
}

NSView* Labelled(NSString* label, NSView* content) {
    NSTextField* text = [NSTextField labelWithString:label];
    text.alignment = NSTextAlignmentRight;
    [text.widthAnchor constraintEqualToConstant:111].active = YES;
    NSStackView* row = Stack(@[text, content], NSUserInterfaceLayoutOrientationHorizontal);
    row.alignment = NSLayoutAttributeCenterY;
    return row;
}

NSTextField* Input(NSString* value, NSString* label, CGFloat width) {
    NSTextField* input = [NSTextField textFieldWithString:value ?: @""];
    [input.widthAnchor constraintEqualToConstant:width].active = YES;
    [input setAccessibilityLabel:label];
    return input;
}

NSArray<NSArray<NSString*>*>* ScalarFields() {
    return @[
        @[@"namePrefix", @"Prefix"], @[@"firstName", @"First name"], @[@"middleName", @"Middle name"],
        @[@"lastName", @"Last name"], @[@"nameSuffix", @"Suffix"], @[@"maidenName", @"Previous surname"],
        @[@"nickname", @"Nickname"], @[@"company", @"Company"], @[@"department", @"Department"],
        @[@"jobTitle", @"Job title"], @[@"phoneticFirstName", @"Phonetic first"],
        @[@"phoneticMiddleName", @"Phonetic middle"], @[@"phoneticLastName", @"Phonetic last"],
    ];
}

NSArray<NSArray<NSString*>*>* ListFields() {
    return @[
        @[@"phoneNumbers", @"Phone", @"number"], @[@"emails", @"Email", @"email"],
        @[@"urlAddresses", @"Website", @"url"],
    ];
}
}  // namespace

@implementation SveltynxContactForm
- (BOOL)shows:(NSString*)key {
    id displayed = self.options[@"displayedPropertyKeys"];
    return ![displayed isKindOfClass:NSArray.class] || [displayed containsObject:key];
}

- (void)resizeDocument {
    [self.fields layoutSubtreeIfNeeded];
    [self.formDocument setFrameSize:NSMakeSize(ContentWidth, ceil(self.fields.fittingSize.height) + 4)];
}

- (void)finish {
    if (NSWindow* parent = self.window.sheetParent) [parent endSheet:self.window];
}

- (void)cancel:(id)sender {
    if (!self.saving) [self finish];
}

- (void)commit:(id)sender {
    if (self.saving || ![self.window makeFirstResponder:nil]) return;
    NSMutableDictionary* edits = [NSMutableDictionary dictionary];
    if (self.type) edits[@"contactType"] = self.type.indexOfSelectedItem == 1 ? @"company" : @"person";
    for (NSString* field in self.inputs) {
        NSString* value = self.inputs[field].stringValue;
        if (![value isEqualToString:StringOption(self.contact, field) ?: @""]) edits[field] = value;
    }
    for (NSArray<NSString*>* definition in ListFields()) {
        NSArray* rows = self.lists[definition[0]];
        if (!rows) continue;
        NSMutableArray* items = [NSMutableArray array];
        for (NSDictionary* row in rows) {
            NSString* value = [row[@"input"] stringValue];
            if (!value.length) continue;
            NSString* label = [row[@"label"] stringValue];
            NSMutableDictionary* item = [@{definition[2]: value, @"label": label} mutableCopy];
            item[@"id"] = row[@"id"];
            [items addObject:item];
        }
        NSMutableArray* original = [NSMutableArray array];
        for (NSDictionary* record in self.contact[definition[0]]) {
            NSString* value = StringOption(record, definition[2]);
            if (!value.length) continue;
            NSMutableDictionary* item = [@{definition[2]: value,
                                           @"label": StringOption(record, @"label") ?: @""} mutableCopy];
            item[@"id"] = record[@"id"];
            [original addObject:item];
        }
        if (![items isEqualToArray:original]) edits[definition[0]] = items;
    }
    self.saving = YES;
    self.saveButton.enabled = NO;
    self.cancelButton.enabled = NO;
    self.errorLabel.stringValue = @"";
    self.save(edits, ^(NSString* error) {
        self.saving = NO;
        if (!self.complete) return;
        if (!error) {
            [self finish];
            return;
        }
        self.errorLabel.stringValue = error;
        self.saveButton.enabled = YES;
        self.cancelButton.enabled = YES;
    });
}

- (void)addRow:(NSButton*)sender {
    NSString* key = sender.identifier;
    for (NSArray<NSString*>* definition in ListFields()) {
        if ([key isEqualToString:definition[0]]) {
            [self insertRow:definition initial:@{}];
            break;
        }
    }
}

- (void)removeRow:(NSButton*)sender {
    NSString* key = sender.identifier;
    NSMutableArray* rows = self.lists[key];
    for (NSUInteger index = 0; index < rows.count; ++index) {
        NSDictionary* row = rows[index];
        if (row[@"remove"] != sender) continue;
        NSView* view = row[@"view"];
        [self.sections[key] removeArrangedSubview:view];
        [view removeFromSuperview];
        [rows removeObjectAtIndex:index];
        [self resizeDocument];
        break;
    }
}

- (void)insertRow:(NSArray<NSString*>*)definition initial:(NSDictionary*)initial {
    NSString* key = definition[0];
    NSString* name = definition[1];
    NSTextField* input = Input(initial[definition[2]], name, 239);
    NSTextField* label = Input(initial[@"label"], [name stringByAppendingString:@" label"], 82);
    label.placeholderString = @"Label";
    NSButton* remove = [NSButton buttonWithTitle:@"−" target:self action:@selector(removeRow:)];
    remove.identifier = key;
    [remove setAccessibilityLabel:[@"Remove " stringByAppendingString:name.lowercaseString]];
    NSView* row = Labelled(name, Stack(@[input, label, remove], NSUserInterfaceLayoutOrientationHorizontal));
    NSStackView* section = self.sections[key];
    [section insertArrangedSubview:row atIndex:section.arrangedSubviews.count - 1];
    NSMutableDictionary* item = [@{@"view": row, @"input": input, @"label": label, @"remove": remove} mutableCopy];
    item[@"id"] = initial[@"id"];
    [self.lists[key] addObject:item];
    [self resizeDocument];
}

- (void)buildFields {
    self.inputs = [NSMutableDictionary dictionary];
    self.lists = [NSMutableDictionary dictionary];
    self.sections = [NSMutableDictionary dictionary];

    if (self.editing && [self shows:@"contactType"]) {
        self.type = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
        [self.type addItemsWithTitles:@[@"Person", @"Company"]];
        [self.type selectItemAtIndex:[self.contact[@"contactType"] isEqual:@"company"] ? 1 : 0];
        [self.type setAccessibilityLabel:@"Contact type"];
        [self.fields addArrangedSubview:Labelled(@"Type", self.type)];
    }
    for (NSArray<NSString*>* definition in ScalarFields()) {
        NSString* key = definition[0];
        if (![self shows:key]) continue;
        NSString* value = StringOption(self.contact, key);
        if (self.editing) {
            NSTextField* input = Input(value, definition[1], FieldWidth);
            self.inputs[key] = input;
            [self.fields addArrangedSubview:Labelled(definition[1], input)];
        } else if (value.length) {
            NSTextField* text = [NSTextField labelWithString:value];
            text.selectable = YES;
            [text.widthAnchor constraintLessThanOrEqualToConstant:FieldWidth].active = YES;
            [self.fields addArrangedSubview:Labelled(definition[1], text)];
        }
    }
    for (NSArray<NSString*>* definition in ListFields()) {
        NSString* key = definition[0];
        if (![self shows:key]) continue;
        NSString* label = definition[1];
        NSArray* entries = self.contact[key];
        if (!self.editing) {
            for (NSDictionary* entry in entries) {
                NSString* value = StringOption(entry, definition[2]);
                if (!value.length) continue;
                NSTextField* text = [NSTextField labelWithString:value];
                text.selectable = YES;
                [text.widthAnchor constraintLessThanOrEqualToConstant:FieldWidth].active = YES;
                [self.fields addArrangedSubview:Labelled(label, text)];
            }
            continue;
        }
        NSButton* add = [NSButton buttonWithTitle:[@"Add " stringByAppendingString:label.lowercaseString]
                                          target:self action:@selector(addRow:)];
        add.identifier = key;
        NSStackView* section = Stack(@[Labelled(@"", add)], NSUserInterfaceLayoutOrientationVertical);
        section.alignment = NSLayoutAttributeLeading;
        self.sections[key] = section;
        self.lists[key] = [NSMutableArray array];
        [self.fields addArrangedSubview:section];
        for (NSDictionary* entry in entries) [self insertRow:definition initial:entry];
    }
}

- (void)present {
    id editing = self.options[@"allowsEditing"];
    self.editing = ![editing isKindOfClass:NSNumber.class] || [editing boolValue];
    NSString* title = self.creating ? @"New Contact" : StringOption(self.contact, @"name");
    if (!title.length) title = StringOption(self.options, @"alternateName") ?: @"Contact";
    NSTextField* heading = [NSTextField labelWithString:title];
    heading.font = [NSFont systemFontOfSize:17 weight:NSFontWeightSemibold];
    [heading setAccessibilityRole:NSAccessibilityHeadingRole];
    [heading.widthAnchor constraintLessThanOrEqualToConstant:ContentWidth].active = YES;
    NSMutableArray* content = [NSMutableArray arrayWithObject:heading];
    if (NSString* message = StringOption(self.options, @"message")) {
        NSTextField* text = [NSTextField wrappingLabelWithString:message];
        text.maximumNumberOfLines = 3;
        [text.widthAnchor constraintLessThanOrEqualToConstant:ContentWidth].active = YES;
        [content addObject:text];
    }

    self.formDocument = [SveltynxContactFormDocument new];
    self.fields = Stack(@[], NSUserInterfaceLayoutOrientationVertical);
    self.fields.alignment = NSLayoutAttributeLeading;
    self.fields.translatesAutoresizingMaskIntoConstraints = NO;
    [self.formDocument addSubview:self.fields];
    [self.fields.leadingAnchor constraintEqualToAnchor:self.formDocument.leadingAnchor].active = YES;
    [self.fields.topAnchor constraintEqualToAnchor:self.formDocument.topAnchor].active = YES;
    [self buildFields];
    [self resizeDocument];

    NSScrollView* scroll = [NSScrollView new];
    scroll.documentView = self.formDocument;
    scroll.borderType = NSNoBorder;
    scroll.hasVerticalScroller = YES;
    scroll.autohidesScrollers = YES;
    [scroll.widthAnchor constraintEqualToConstant:ContentWidth + 20].active = YES;
    [scroll.heightAnchor constraintEqualToConstant:MIN(365, MAX(90, self.formDocument.frame.size.height))].active = YES;
    [content addObject:scroll];
    self.errorLabel = [NSTextField wrappingLabelWithString:@""];
    self.errorLabel.textColor = NSColor.systemRedColor;
    self.errorLabel.maximumNumberOfLines = 2;
    [self.errorLabel.widthAnchor constraintEqualToConstant:ContentWidth].active = YES;
    [content addObject:self.errorLabel];

    NSString* cancel = StringOption(self.options, @"cancelButtonTitle") ?: (self.editing ? @"Cancel" : @"Done");
    self.cancelButton = [NSButton buttonWithTitle:cancel target:self action:@selector(cancel:)];
    self.cancelButton.keyEquivalent = self.editing ? @"\e" : @"\r";
    NSMutableArray* buttons = [NSMutableArray arrayWithObject:self.cancelButton];
    if (self.editing) {
        self.saveButton = [NSButton buttonWithTitle:@"Save" target:self action:@selector(commit:)];
        self.saveButton.keyEquivalent = @"\r";
        [buttons addObject:self.saveButton];
    }
    NSStackView* footer = Stack(buttons, NSUserInterfaceLayoutOrientationHorizontal);
    [content addObject:footer];
    NSStackView* layout = Stack(content, NSUserInterfaceLayoutOrientationVertical);
    layout.spacing = 12;
    layout.alignment = NSLayoutAttributeLeading;
    layout.edgeInsets = NSEdgeInsetsMake(22, 22, 18, 22);
    [footer.trailingAnchor constraintEqualToAnchor:layout.trailingAnchor constant:-22].active = YES;
    NSSize fitting = layout.fittingSize;
    NSPanel* panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, fitting.width, fitting.height)
        styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    panel.title = @"Contacts";
    panel.contentView = layout;
    panel.releasedWhenClosed = NO;
    panel.autorecalculatesKeyViewLoop = YES;
    panel.initialFirstResponder = self.inputs[@"firstName"] ?: self.cancelButton;
    if ([self.options[@"preventAnimation"] isEqual:@YES]) panel.animationBehavior = NSWindowAnimationBehaviorNone;
    self.window = panel;

    __weak SveltynxContactForm* weakSelf = self;
    self.closingObserver = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification
        object:self.parent queue:nil usingBlock:^(NSNotification*) { [weakSelf finish]; }];
    [self.parent beginSheet:panel completionHandler:^(NSModalResponse) {
        [NSNotificationCenter.defaultCenter removeObserver:self.closingObserver];
        self.closingObserver = nil;
        void (^done)(void) = self.complete;
        self.complete = nil;
        if (done) done();
    }];
}
@end

namespace sveltynx::desktop::contacts {
bool ShowContactForm(NSWindow* parent, NSDictionary* contact, NSDictionary* options,
                     bool creating, FormSave save, void (^complete)(void)) {
    if (!parent || !parent.visible || parent.attachedSheet) return false;
    SveltynxContactForm* controller = [SveltynxContactForm new];
    controller.parent = parent;
    controller.contact = contact;
    controller.options = options;
    controller.creating = creating;
    controller.save = save;
    controller.complete = complete;
    [controller present];
    return true;
}
}
