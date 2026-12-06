// v1 schema. IDs are UUIDs and rows carry updated_at so optional sync can be added later.
// Units are always metric in storage: kg, m, cm, ml, seconds, epoch ms (UTC).
export const SCHEMA_V1 = `
CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);

CREATE TABLE runs (
  id TEXT PRIMARY KEY NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('run','walk','treadmill','indoor_walk')),
  status TEXT NOT NULL CHECK (status IN ('active','paused','completed')),
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  segment INTEGER NOT NULL DEFAULT 0,        -- increments on each resume
  active_s REAL NOT NULL DEFAULT 0,          -- accumulated un-paused time before resumed_at
  resumed_at INTEGER,                        -- set while status = 'active'
  duration_s REAL,                           -- timer time (excludes manual pauses)
  moving_s REAL,
  distance_m REAL,
  avg_pace REAL,                             -- s per km
  best_pace REAL,
  elev_gain_m REAL,
  calories REAL,                             -- estimated
  gps_quality REAL,                          -- 0..1, used to gate PRs
  splits TEXT,                               -- JSON
  best_efforts TEXT,                         -- JSON {1000: s, 3000: s, ...}
  route TEXT,                                -- JSON processed [lon,lat][]; raw samples live in gps_points
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX runs_start ON runs(start_time);

CREATE TABLE gps_points (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  segment INTEGER NOT NULL,
  lat REAL NOT NULL, lon REAL NOT NULL,
  alt REAL, accuracy REAL, speed REAL,
  ts INTEGER NOT NULL
);
CREATE INDEX gps_run_ts ON gps_points(run_id, ts);

CREATE TABLE exercises (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  equipment TEXT NOT NULL,
  primary_muscles TEXT NOT NULL DEFAULT '',
  secondary_muscles TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  is_custom INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX exercises_name ON exercises(name);

CREATE TABLE routines (
  id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, notes TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE routine_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  routine_id TEXT NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  order_index INTEGER NOT NULL,
  target_sets INTEGER NOT NULL DEFAULT 3,
  target_reps INTEGER NOT NULL DEFAULT 10,
  rest_s INTEGER NOT NULL DEFAULT 90
);
CREATE INDEX routine_ex_routine ON routine_exercises(routine_id, order_index);

CREATE TABLE workouts (
  id TEXT PRIMARY KEY NOT NULL,
  routine_id TEXT REFERENCES routines(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','completed')),
  start_time INTEGER NOT NULL,
  end_time INTEGER,
  notes TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX workouts_start ON workouts(start_time);
-- at most one active workout: prevents duplicates when "start" is tapped twice
CREATE UNIQUE INDEX workouts_one_active ON workouts(status) WHERE status = 'active';

CREATE TABLE workout_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  order_index INTEGER NOT NULL,
  rest_s INTEGER NOT NULL DEFAULT 90,
  notes TEXT
);
CREATE INDEX wex_workout ON workout_exercises(workout_id, order_index);
CREATE INDEX wex_exercise ON workout_exercises(exercise_id);

CREATE TABLE workout_sets (
  id TEXT PRIMARY KEY NOT NULL,
  workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  set_number INTEGER NOT NULL,
  weight_kg REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  set_type TEXT NOT NULL DEFAULT 'working' CHECK (set_type IN ('warmup','working','drop','failure')),
  completed INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER
);
CREATE INDEX wset_wex ON workout_sets(workout_exercise_id, set_number);

CREATE TABLE foods (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  serving_name TEXT NOT NULL DEFAULT '100 g',
  serving_g REAL NOT NULL DEFAULT 100,
  kcal REAL NOT NULL, protein REAL NOT NULL, carbs REAL NOT NULL, fat REAL NOT NULL, fibre REAL NOT NULL DEFAULT 0, -- per 100 g
  source TEXT NOT NULL,
  is_custom INTEGER NOT NULL DEFAULT 0,
  favorite INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX foods_name ON foods(name);

CREATE TABLE food_logs (
  id TEXT PRIMARY KEY NOT NULL,
  food_id TEXT NOT NULL REFERENCES foods(id),
  meal TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','snacks','dinner')),
  grams REAL NOT NULL,
  day TEXT NOT NULL,
  logged_at INTEGER NOT NULL
);
CREATE INDEX food_logs_day ON food_logs(day);

CREATE TABLE meal_templates (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE meal_template_items (
  id TEXT PRIMARY KEY NOT NULL,
  template_id TEXT NOT NULL REFERENCES meal_templates(id) ON DELETE CASCADE,
  food_id TEXT NOT NULL REFERENCES foods(id),
  grams REAL NOT NULL
);

CREATE TABLE water_logs (id TEXT PRIMARY KEY NOT NULL, ml REAL NOT NULL, day TEXT NOT NULL, logged_at INTEGER NOT NULL);
CREATE INDEX water_day ON water_logs(day);

-- type: weight | body_fat | resting_hr | sleep_h | waist | chest | ... | custom:<name>
-- source distinguishes manual entry, device measurement and app estimate (PRD 8.3).
CREATE TABLE body_measurements (
  id TEXT PRIMARY KEY NOT NULL,
  type TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','device','estimated')),
  notes TEXT,
  recorded_at INTEGER NOT NULL
);
CREATE INDEX body_type_time ON body_measurements(type, recorded_at);

CREATE TABLE progress_photos (
  id TEXT PRIMARY KEY NOT NULL,
  uri TEXT NOT NULL,
  pose TEXT NOT NULL CHECK (pose IN ('front','side','back')),
  recorded_at INTEGER NOT NULL
);

-- cache of health-platform step totals; source allows watch/HR data later
CREATE TABLE daily_steps (day TEXT PRIMARY KEY NOT NULL, steps INTEGER NOT NULL, source TEXT NOT NULL, updated_at INTEGER NOT NULL);
`;
