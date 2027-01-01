CREATE TABLE members (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT);
CREATE TABLE loans (id INTEGER PRIMARY KEY, book INTEGER NOT NULL, member INTEGER NOT NULL REFERENCES members (id), due TEXT NOT NULL, returned TEXT);
CREATE INDEX loans_of_member ON loans (member);
