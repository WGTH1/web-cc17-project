-- EcoQuest Migration 0002: room_states table (matches backend/models.py RoomState)
-- Security: RLS enabled + REVOKE ALL for anon/authenticated (server-side FastAPI access only).

CREATE TABLE IF NOT EXISTS public.room_states (
    user_id BIGINT PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
    data TEXT NOT NULL DEFAULT '[]',
    plan TEXT,
    team VARCHAR(16),
    outfit VARCHAR(16) NOT NULL DEFAULT 'classic',
    version INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS ix_room_states_team
    ON public.room_states(team)
    WHERE team IS NOT NULL;

ALTER TABLE public.room_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.room_states FROM anon, authenticated;
