-- The words of every note, for searching. The owner is one of them, so a search only reads the notes
-- of who asks. The text itself stays in `note`, and the triggers keep the words up to date.
CREATE VIRTUAL TABLE `note_search` USING fts5(
	title, body, userId,
	content = 'note', content_rowid = 'number',
	tokenize = 'unicode61 remove_diacritics 2'
);
--> statement-breakpoint
CREATE TRIGGER `note_search_insert` AFTER INSERT ON `note` BEGIN
	INSERT INTO `note_search` (rowid, title, body, userId)
	VALUES (new.number, new.title, new.body, new.userId);
END;
--> statement-breakpoint
CREATE TRIGGER `note_search_delete` AFTER DELETE ON `note` BEGIN
	INSERT INTO `note_search` (`note_search`, rowid, title, body, userId)
	VALUES ('delete', old.number, old.title, old.body, old.userId);
END;
--> statement-breakpoint
CREATE TRIGGER `note_search_update` AFTER UPDATE OF title, body, userId ON `note` BEGIN
	INSERT INTO `note_search` (`note_search`, rowid, title, body, userId)
	VALUES ('delete', old.number, old.title, old.body, old.userId);
	INSERT INTO `note_search` (rowid, title, body, userId)
	VALUES (new.number, new.title, new.body, new.userId);
END;
