-- Decisions are append-only, including for writers outside the HTTP API.
CREATE FUNCTION reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Exception history is immutable';
END;
$$;
CREATE TRIGGER immutable_exception_history BEFORE UPDATE OR DELETE ON "ExceptionHistory"
FOR EACH ROW EXECUTE FUNCTION reject_history_change();
