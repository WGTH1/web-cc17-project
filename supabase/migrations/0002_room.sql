create table if not exists room_states (
 user_id integer primary key references users(id) on delete cascade,
 data text not null default '[]', plan text, team varchar(16), outfit varchar(16) default 'classic', version integer not null default 1
);
create index if not exists ix_room_states_team on room_states(team);
alter table room_states enable row level security;
