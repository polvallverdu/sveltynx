#include "calendar-sheet.h"

using sveltynx::desktop::calendar::CompleteSheet;
using sveltynx::desktop::calendar::Presentation;
using sveltynx::desktop::calendar::RemoveSheetEvent;
using sveltynx::desktop::calendar::SaveSheetEvent;

@interface SveltynxCalendarSheet : NSWindowController
@property(nonatomic, weak) NSWindow* parent;
@property(nonatomic) EKEvent* event;
@property(nonatomic) NSArray<EKCalendar*>* calendars;
@property(nonatomic) Presentation presentation;
@property(nonatomic) BOOL allowsEditing;
@property(nonatomic) BOOL showsCalendar;
@property(nonatomic) BOOL editing;
@property(nonatomic, copy) SaveSheetEvent save;
@property(nonatomic, copy) RemoveSheetEvent remove;
@property(nonatomic, copy) CompleteSheet complete;
@property(nonatomic) id closingObserver;
@property(nonatomic) NSTextField* titleField;
@property(nonatomic) NSTextField* locationField;
@property(nonatomic) NSDatePicker* start;
@property(nonatomic) NSDatePicker* end;
@property(nonatomic) NSButton* allDay;
@property(nonatomic) NSPopUpButton* calendarChoice;
@property(nonatomic) NSPopUpButton* recurrenceSpan;
@property(nonatomic) NSTextView* notes;
@property(nonatomic) NSTextField* errorLabel;
@property(nonatomic) NSCalendar* dateCalendar;
- (void)present;
@end

namespace {
constexpr CGFloat FormWidth = 355;
constexpr NSInteger SavedResponse = NSModalResponseOK;
constexpr NSInteger DoneResponse = NSModalResponseStop;
constexpr NSInteger DeletedResponse = NSModalResponseContinue;

NSTextField* Input(NSString* value, NSString* label) {
    NSTextField* field = [NSTextField textFieldWithString:value ?: @""];
    [field setAccessibilityLabel:label];
    return field;
}

NSDatePicker* DateInput(NSDate* date, NSCalendar* calendar, NSString* label) {
    NSDatePicker* picker = [NSDatePicker new];
    picker.datePickerStyle = NSDatePickerStyleTextFieldAndStepper;
    picker.calendar = calendar;
    picker.timeZone = calendar.timeZone;
    picker.dateValue = date;
    [picker setAccessibilityLabel:label];
    return picker;
}

NSStackView* Stack(NSArray<NSView*>* views, NSUserInterfaceLayoutOrientation orientation) {
    NSStackView* stack = [NSStackView stackViewWithViews:views];
    stack.orientation = orientation;
    stack.spacing = 8;
    return stack;
}

NSArray<NSView*>* Row(NSString* name, NSView* content) {
    NSTextField* label = [NSTextField labelWithString:name];
    label.alignment = NSTextAlignmentRight;
    [[label.widthAnchor constraintEqualToConstant:89] setActive:YES];
    [[content.widthAnchor constraintLessThanOrEqualToConstant:FormWidth] setActive:YES];
    return @[label, content];
}

NSTextField* Wrapped(NSString* value) {
    NSTextField* field = [NSTextField wrappingLabelWithString:value ?: @""];
    field.preferredMaxLayoutWidth = FormWidth;
    field.maximumNumberOfLines = 5;
    field.selectable = YES;
    return field;
}
}  // namespace

@implementation SveltynxCalendarSheet
- (void)present {
    self.editing = self.presentation != Presentation::View;
    self.dateCalendar = [NSCalendar.currentCalendar copy];
    if (self.event.timeZone) self.dateCalendar.timeZone = self.event.timeZone;
    [self buildForm];
    __weak SveltynxCalendarSheet* weakSelf = self;
    self.closingObserver = [NSNotificationCenter.defaultCenter
        addObserverForName:NSWindowWillCloseNotification object:self.parent queue:nil
        usingBlock:^(NSNotification*) {
            SveltynxCalendarSheet* sheet = weakSelf;
            if (sheet) [sheet finish:NSModalResponseCancel];
        }];
    [self.parent beginSheet:self.window completionHandler:^(NSModalResponse response) {
        [NSNotificationCenter.defaultCenter removeObserver:self.closingObserver];
        self.closingObserver = nil;
        CompleteSheet complete = self.complete;
        self.complete = nil;
        NSString* action = response == SavedResponse ? @"saved" :
                           response == DoneResponse ? @"done" :
                           response == DeletedResponse ? @"deleted" : @"canceled";
        if (complete) complete(action);
    }];
}

- (void)finish:(NSModalResponse)response {
    NSWindow* parent = self.window.sheetParent;
    if (parent) [parent endSheet:self.window returnCode:response];
}

- (void)cancel:(id)sender {
    [self finish:NSModalResponseCancel];
}

- (void)done:(id)sender {
    [self finish:DoneResponse];
}

- (void)edit:(id)sender {
    self.editing = YES;
    [self buildForm];
    [self.window makeFirstResponder:self.titleField];
}

- (void)commit:(id)sender {
    if (![self.window makeFirstResponder:nil]) return;
    if (!self.calendarChoice.selectedItem || !self.calendarChoice.selectedItem.isEnabled) {
        self.errorLabel.stringValue = @"Choose a writable calendar.";
        return;
    }
    BOOL allDay = self.allDay.state == NSControlStateValueOn;
    NSDate* start = self.start.dateValue;
    NSDate* end = self.end.dateValue;
    if (allDay) {
        start = [self.dateCalendar startOfDayForDate:start];
        end = [self.dateCalendar dateByAddingUnit:NSCalendarUnitDay value:1
            toDate:[self.dateCalendar startOfDayForDate:end] options:0];
    }
    if ([start compare:end] != NSOrderedAscending) {
        self.errorLabel.stringValue = @"The end must be after the start.";
        [self.window makeFirstResponder:self.end];
        return;
    }
    EKSpan span = self.recurrenceSpan.indexOfSelectedItem == 1 ? EKSpanFutureEvents : EKSpanThisEvent;
    NSString* error = self.save(self.calendarChoice.selectedItem.representedObject,
        self.titleField.stringValue, self.locationField.stringValue, self.notes.string,
        start, end, allDay, span);
    if (error) {
        self.errorLabel.stringValue = error;
        return;
    }
    [self finish:self.presentation == Presentation::View ? DoneResponse : SavedResponse];
}

- (void)confirmDelete:(id)sender {
    NSAlert* confirmation = [NSAlert new];
    confirmation.messageText = @"Delete this event?";
    EKSpan span = self.recurrenceSpan.indexOfSelectedItem == 1 ? EKSpanFutureEvents : EKSpanThisEvent;
    if (span == EKSpanFutureEvents) {
        confirmation.messageText = @"Delete this and future events?";
    }
    [[confirmation addButtonWithTitle:@"Cancel"] setKeyEquivalent:@"\e"];
    NSButton* remove = [confirmation addButtonWithTitle:@"Delete"];
    remove.hasDestructiveAction = YES;
    [confirmation beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse answer) {
        if (answer != NSAlertSecondButtonReturn || !self.window.sheetParent) return;
        NSString* error = self.remove(span);
        if (error) self.errorLabel.stringValue = error;
        else [self finish:DeletedResponse];
    }];
}

- (void)allDayChanged:(id)sender {
    BOOL allDay = self.allDay.state == NSControlStateValueOn;
    NSDatePickerElementFlags elements = NSDatePickerElementFlagYearMonthDay;
    if (!allDay) elements |= NSDatePickerElementFlagHourMinute;
    self.start.datePickerElements = elements;
    self.end.datePickerElements = elements;
}

- (NSArray<NSArray<NSView*>*>*)editRowsWithEnd:(NSDate*)end {
    EKEvent* event = self.event;
    self.titleField = Input(event.title, @"Title");
    self.locationField = Input(event.location, @"Location");
    self.calendarChoice = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
    [self.calendarChoice setAccessibilityLabel:@"Calendar"];
    self.calendarChoice.menu.autoenablesItems = NO;
    NSInteger selected = -1;
    for (EKCalendar* calendar in self.calendars) {
        NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:calendar.title ?: @"Calendar"
                                                   action:nil keyEquivalent:@""];
        item.representedObject = calendar;
        [self.calendarChoice.menu addItem:item];
        if ([calendar.calendarIdentifier isEqualToString:event.calendar.calendarIdentifier]) {
            selected = self.calendarChoice.numberOfItems - 1;
        }
    }
    if (selected >= 0) [self.calendarChoice selectItemAtIndex:selected];

    self.start = DateInput(event.startDate, self.dateCalendar, @"Starts");
    self.end = DateInput(end, self.dateCalendar, @"Ends");
    self.allDay = [NSButton checkboxWithTitle:@"All day" target:self action:@selector(allDayChanged:)];
    self.allDay.state = event.isAllDay ? NSControlStateValueOn : NSControlStateValueOff;
    [self allDayChanged:nil];

    NSScrollView* scroll = [NSTextView scrollableTextView];
    self.notes = (NSTextView*)scroll.documentView;
    self.notes.richText = NO;
    self.notes.string = event.notes ?: @"";
    [self.notes setAccessibilityLabel:@"Notes"];
    [scroll.heightAnchor constraintEqualToConstant:70].active = YES;
    scroll.borderType = NSBezelBorder;
    for (NSView* view in @[self.titleField, self.locationField, scroll]) {
        [view.widthAnchor constraintEqualToConstant:FormWidth].active = YES;
    }

    NSMutableArray* rows = [@[Row(@"Title", self.titleField), Row(@"Location", self.locationField),
        Row(@"Calendar", self.calendarChoice), Row(@"", self.allDay),
        Row(@"Starts", self.start), Row(@"Ends", self.end), Row(@"Notes", scroll)] mutableCopy];
    if (self.presentation != Presentation::Create && event.hasRecurrenceRules) {
        self.recurrenceSpan = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:NO];
        [self.recurrenceSpan addItemsWithTitles:@[@"This Event", @"This and Future Events"]];
        [self.recurrenceSpan setAccessibilityLabel:@"Apply changes to"];
        [rows addObject:Row(@"Apply to", self.recurrenceSpan)];
    }
    return rows;
}

- (NSArray<NSArray<NSView*>*>*)viewRowsWithEnd:(NSDate*)end {
    EKEvent* event = self.event;
    NSDateFormatter* dates = [NSDateFormatter new];
    dates.dateStyle = NSDateFormatterMediumStyle;
    dates.timeStyle = event.isAllDay ? NSDateFormatterNoStyle : NSDateFormatterShortStyle;
    dates.timeZone = self.dateCalendar.timeZone;
    NSMutableArray* rows = [@[Row(@"Starts", Wrapped([dates stringFromDate:event.startDate])),
                              Row(@"Ends", Wrapped([dates stringFromDate:end]))] mutableCopy];
    if (event.location.length) [rows addObject:Row(@"Location", Wrapped(event.location))];
    if (self.showsCalendar && event.calendar.title.length) {
        [rows addObject:Row(@"Calendar", Wrapped(event.calendar.title))];
    }
    if (event.notes.length) [rows addObject:Row(@"Notes", Wrapped(event.notes))];
    return rows;
}

- (void)buildForm {
    NSDate* end = self.event.endDate;
    if (self.event.isAllDay && [end isEqualToDate:[self.dateCalendar startOfDayForDate:end]] &&
        [self.event.startDate compare:end] == NSOrderedAscending) {
        end = [self.dateCalendar dateByAddingUnit:NSCalendarUnitDay value:-1 toDate:end options:0];
    }
    NSString* heading = self.editing
        ? (self.presentation == Presentation::Create ? @"New Event" : @"Edit Event")
        : (self.event.title.length ? self.event.title : @"Event");
    NSTextField* title = [NSTextField labelWithString:heading];
    title.lineBreakMode = NSLineBreakByTruncatingTail;
    [[title.widthAnchor constraintLessThanOrEqualToConstant:450] setActive:YES];
    title.font = [NSFont systemFontOfSize:16 weight:NSFontWeightSemibold];
    [title setAccessibilityRole:NSAccessibilityHeadingRole];

    NSGridView* grid = [NSGridView gridViewWithViews:self.editing
        ? [self editRowsWithEnd:end] : [self viewRowsWithEnd:end]];
    grid.columnSpacing = 12;
    grid.rowSpacing = 8;
    [grid columnAtIndex:1].xPlacement = NSGridCellPlacementLeading;

    self.errorLabel = [NSTextField wrappingLabelWithString:@""];
    self.errorLabel.textColor = NSColor.systemRedColor;
    [[self.errorLabel.widthAnchor constraintEqualToConstant:FormWidth] setActive:YES];
    self.errorLabel.maximumNumberOfLines = 2;
    NSMutableArray* buttons = [NSMutableArray array];
    if (self.editing) {
        NSButton* cancel = [NSButton buttonWithTitle:@"Cancel" target:self action:@selector(cancel:)];
        cancel.keyEquivalent = @"\e";
        NSButton* save = [NSButton buttonWithTitle:@"Save" target:self action:@selector(commit:)];
        save.keyEquivalent = @"\r";
        if (self.remove) {
            NSButton* remove = [NSButton buttonWithTitle:@"Delete…" target:self action:@selector(confirmDelete:)];
            remove.hasDestructiveAction = YES;
            [buttons addObject:remove];
        }
        [buttons addObjectsFromArray:@[cancel, save]];
    } else {
        if (self.allowsEditing) {
            [buttons addObject:[NSButton buttonWithTitle:@"Edit" target:self action:@selector(edit:)]];
        }
        NSButton* done = [NSButton buttonWithTitle:@"Done" target:self action:@selector(done:)];
        done.keyEquivalent = @"\r";
        [buttons addObject:done];
    }

    NSStackView* footer = Stack(buttons, NSUserInterfaceLayoutOrientationHorizontal);
    NSStackView* content = Stack(@[title, grid, self.errorLabel, footer], NSUserInterfaceLayoutOrientationVertical);
    content.spacing = 12;
    content.alignment = NSLayoutAttributeLeading;
    content.edgeInsets = NSEdgeInsetsMake(20, 22, 18, 22);
    [footer.trailingAnchor constraintEqualToAnchor:content.trailingAnchor constant:-22].active = YES;
    NSSize size = NSMakeSize(512, self.editing ? (self.recurrenceSpan ? 445 : 410) : 315);
    if (!self.window) {
        NSPanel* panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, size.width, size.height)
            styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
        panel.title = @"Calendar";
        panel.releasedWhenClosed = NO;
        panel.autorecalculatesKeyViewLoop = YES;
        self.window = panel;
    }
    self.window.contentView = content;
    NSSize fitting = content.fittingSize;
    [self.window setContentSize:NSMakeSize(MAX(size.width, fitting.width), MAX(size.height, fitting.height))];
    if (self.editing) self.window.initialFirstResponder = self.titleField;
}
@end

namespace sveltynx::desktop::calendar {
void ShowEventSheet(NSWindow* parent, EKEvent* event, NSArray<EKCalendar*>* calendars,
                    Presentation presentation, bool allowsEditing, bool showsCalendar,
                    SaveSheetEvent save, RemoveSheetEvent remove, CompleteSheet complete) {
    SveltynxCalendarSheet* controller = [SveltynxCalendarSheet new];
    controller.parent = parent;
    controller.event = event;
    controller.calendars = calendars;
    controller.presentation = presentation;
    controller.allowsEditing = allowsEditing;
    controller.showsCalendar = showsCalendar;
    controller.save = save;
    controller.remove = remove;
    controller.complete = complete;
    [controller present];
}
}  // namespace sveltynx::desktop::calendar
