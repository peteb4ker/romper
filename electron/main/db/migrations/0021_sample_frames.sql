-- The file's length in sample frames when its header was last read, so
-- preparing a write reads only new and changed files. Null for existing
-- samples until then: the next write summary reads each header once more.
ALTER TABLE `samples` ADD `wav_frames` integer;
