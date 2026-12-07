-- A household may add at most households.max_extra_guests "extra" guests.
-- Enforced in the database so no code path (web, game, admin, a bug) can exceed it.
-- The household row is locked so two concurrent RSVPs can't both slip under the cap.
CREATE FUNCTION enforce_extra_guest_cap() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  cap smallint;
  used integer;
BEGIN
  IF NEW.kind <> 'extra' THEN
    RETURN NEW;
  END IF;
  SELECT max_extra_guests INTO cap FROM households WHERE id = NEW.household_id FOR UPDATE;
  SELECT count(*) INTO used FROM guests
    WHERE household_id = NEW.household_id AND kind = 'extra' AND id <> NEW.id;
  IF used + 1 > cap THEN
    RAISE EXCEPTION 'household % allows % extra guest(s)', NEW.household_id, cap
      USING ERRCODE = 'check_violation', CONSTRAINT = 'guests_extra_guest_cap';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER guests_extra_guest_cap
  BEFORE INSERT OR UPDATE OF kind, household_id ON guests
  FOR EACH ROW EXECUTE FUNCTION enforce_extra_guest_cap();
