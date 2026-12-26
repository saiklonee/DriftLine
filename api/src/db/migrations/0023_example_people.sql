-- The teammates in every example workspace. They have no password, so nobody can log in as
-- them, and .invalid addresses can never receive an email. They are made here and not by the
-- app, so that nobody can sign up with one of these addresses first and then be put into
-- the example workspaces of other people.
INSERT INTO "user" (id, name, email) VALUES
  ('example-maya', 'Maya Lind', 'maya@example.invalid'),
  ('example-noah', 'Noah Berg', 'noah@example.invalid'),
  ('example-priya', 'Priya Nair', 'priya@example.invalid');
