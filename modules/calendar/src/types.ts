export type RecurringEventOptions = {
	futureEvents?: boolean;
	instanceStartDate?: string | Date;
};

export type Organizer = {
	isCurrentUser: boolean;
	name?: string;
	role: string;
	status: string;
	type: string;
	url?: string;
};

export type Calendar = {
	id: string;
	title: string;
	sourceId?: string;
	source: Source;
	type?: CalendarType;
	color: string;
	entityType?: EntityTypes;
	allowsModifications: boolean;
	allowedAvailabilities: Availability[];
	isPrimary?: boolean;
	name?: string | null;
	ownerAccount?: string;
	timeZone?: string;
	allowedReminders?: AlarmMethod[];
	allowedAttendeeTypes?: AttendeeType[];
	isVisible?: boolean;
	isSynced?: boolean;
	accessLevel?: CalendarAccessLevel;
};

export type Source = {
	id?: string;
	type: string | SourceType;
	name: string;
	isLocalAccount?: boolean;
};

export type Event = {
	id: string;
	calendarId: string;
	title: string;
	location: string | null;
	creationDate?: string | Date;
	lastModifiedDate?: string | Date;
	timeZone: string;
	endTimeZone?: string;
	url?: string;
	notes: string;
	alarms: Alarm[];
	recurrenceRule: RecurrenceRule | null;
	startDate: string | Date;
	endDate: string | Date;
	originalStartDate?: string | Date;
	isDetached?: boolean;
	allDay: boolean;
	availability: Availability;
	status: EventStatus;
	organizer?: Organizer;
	organizerEmail?: string;
	accessLevel?: EventAccessLevel;
	guestsCanModify?: boolean;
	guestsCanInviteOthers?: boolean;
	guestsCanSeeGuests?: boolean;
	originalId?: string;
	instanceId?: string;
};

export type Reminder = {
	id?: string;
	calendarId?: string;
	title?: string;
	location?: string;
	creationDate?: string | Date;
	lastModifiedDate?: string | Date;
	timeZone?: string;
	url?: string;
	notes?: string;
	alarms?: Alarm[];
	recurrenceRule?: RecurrenceRule | null;
	startDate?: string | Date;
	dueDate?: string | Date;
	allDay?: boolean;
	completed?: boolean;
	completionDate?: string | Date;
};

export type Attendee = {
	id?: string;
	isCurrentUser?: boolean;
	name: string;
	role: AttendeeRole;
	status: AttendeeStatus;
	type: AttendeeType;
	url?: string;
	email?: string;
};

export type Alarm = {
	absoluteDate?: string;
	relativeOffset?: number;
	structuredLocation?: AlarmLocation;
	method?: AlarmMethod;
};

export type AlarmLocation = {
	title?: string;
	proximity?: string;
	radius?: number;
	coords?: {
		latitude?: number;
		longitude?: number;
	};
};

export enum DayOfTheWeek {
	Sunday = 1,
	Monday = 2,
	Tuesday = 3,
	Wednesday = 4,
	Thursday = 5,
	Friday = 6,
	Saturday = 7,
}

export enum MonthOfTheYear {
	January = 1,
	February = 2,
	March = 3,
	April = 4,
	May = 5,
	June = 6,
	July = 7,
	August = 8,
	September = 9,
	October = 10,
	November = 11,
	December = 12,
}

export type RecurrenceRule = {
	frequency: Frequency;
	interval?: number;
	endDate?: string | Date;
	occurrence?: number;
	daysOfTheWeek?: DaysOfTheWeek[];
	daysOfTheMonth?: number[];
	monthsOfTheYear?: MonthOfTheYear[];
	weeksOfTheYear?: number[];
	daysOfTheYear?: number[];
	setPositions?: number[];
};

export type DaysOfTheWeek = {
	dayOfTheWeek: DayOfTheWeek;
	weekNumber?: number;
};

export enum CalendarDialogResultActions {
	done = "done",
	canceled = "canceled",
	deleted = "deleted",
	responded = "responded",
	saved = "saved",
}

export type OpenEventDialogResult = {
	action: Extract<CalendarDialogResultActions, "done" | "canceled" | "deleted" | "responded">;
};

export type DialogEventResult = {
	action: Extract<CalendarDialogResultActions, "done" | "saved" | "canceled" | "deleted">;
	id: string | null;
};

export type PresentationOptions = {
	startNewActivityTask?: boolean;
};

export type OpenEventPresentationOptions = PresentationOptions & {
	allowsEditing?: boolean;
	allowsCalendarPreview?: boolean;
};

export type CalendarDialogParams = {
	id: string;
	instanceStartDate?: string | Date;
};

export enum EntityTypes {
	EVENT = "event",
	REMINDER = "reminder",
}

export enum Frequency {
	DAILY = "daily",
	WEEKLY = "weekly",
	MONTHLY = "monthly",
	YEARLY = "yearly",
}

export enum Availability {
	NOT_SUPPORTED = "notSupported",
	BUSY = "busy",
	FREE = "free",
	TENTATIVE = "tentative",
	UNAVAILABLE = "unavailable",
}

export enum CalendarType {
	LOCAL = "local",
	CALDAV = "caldav",
	EXCHANGE = "exchange",
	SUBSCRIBED = "subscribed",
	BIRTHDAYS = "birthdays",
	UNKNOWN = "unknown",
}

export enum EventStatus {
	NONE = "none",
	CONFIRMED = "confirmed",
	TENTATIVE = "tentative",
	CANCELED = "canceled",
}

export enum SourceType {
	LOCAL = "local",
	EXCHANGE = "exchange",
	CALDAV = "caldav",
	MOBILEME = "mobileme",
	SUBSCRIBED = "subscribed",
	BIRTHDAYS = "birthdays",
}

export enum AttendeeRole {
	UNKNOWN = "unknown",
	REQUIRED = "required",
	OPTIONAL = "optional",
	CHAIR = "chair",
	NON_PARTICIPANT = "nonParticipant",
	ATTENDEE = "attendee",
	ORGANIZER = "organizer",
	PERFORMER = "performer",
	SPEAKER = "speaker",
	NONE = "none",
}

export enum AttendeeStatus {
	UNKNOWN = "unknown",
	PENDING = "pending",
	ACCEPTED = "accepted",
	DECLINED = "declined",
	TENTATIVE = "tentative",
	DELEGATED = "delegated",
	COMPLETED = "completed",
	IN_PROCESS = "inProcess",
	INVITED = "invited",
	NONE = "none",
}

export enum AttendeeType {
	UNKNOWN = "unknown",
	PERSON = "person",
	ROOM = "room",
	GROUP = "group",
	RESOURCE = "resource",
	OPTIONAL = "optional",
	REQUIRED = "required",
	NONE = "none",
}

export enum AlarmMethod {
	ALARM = "alarm",
	ALERT = "alert",
	EMAIL = "email",
	SMS = "sms",
	DEFAULT = "default",
}

export enum EventAccessLevel {
	CONFIDENTIAL = "confidential",
	PRIVATE = "private",
	PUBLIC = "public",
	DEFAULT = "default",
}

export enum CalendarAccessLevel {
	CONTRIBUTOR = "contributor",
	EDITOR = "editor",
	FREEBUSY = "freebusy",
	OVERRIDE = "override",
	OWNER = "owner",
	READ = "read",
	RESPOND = "respond",
	ROOT = "root",
	NONE = "none",
}

export enum ReminderStatus {
	COMPLETED = "completed",
	INCOMPLETE = "incomplete",
}
