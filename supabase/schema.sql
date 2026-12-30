-- Painel de Transformação Corporal — banco central (Supabase / PostgreSQL)
-- Executar UMA vez em: Supabase > SQL Editor > New query > Run. Pode ser executado de novo sem apagar dados.

-- ========== Usuários e controle de sincronização ==========
create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text, email text, settings jsonb not null default '{}'::jsonb,
  status text not null default 'ativa' check (status in ('ativa','inativa')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists sync_counter (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seq bigint not null default 0, updated_at timestamptz not null default now()
);
-- uma linha por registro: versão (concorrência), ordem da mudança e exclusões
create table if not exists sync_state (
  user_id uuid not null references auth.users(id) on delete cascade,
  store text not null check (store in ('exercises','workouts','foods','meals','goals','shortcuts','settings','body','cardio')),
  rec_id text not null, version bigint not null, seq bigint not null,
  deleted boolean not null default false, last_op text, updated_at timestamptz not null default now(),
  primary key (user_id, store, rec_id)
);
-- bancos criados antes do acompanhamento corporal: atualiza a lista de coleções aceitas (não apaga nada)
alter table sync_state drop constraint if exists sync_state_store_check;
alter table sync_state add constraint sync_state_store_check check (store in ('exercises','workouts','foods','meals','goals','shortcuts','settings','body','cardio'));
create index if not exists sync_state_seq on sync_state (user_id, seq);
-- versões substituídas ou excluídas (permite recuperar dados)
create table if not exists sync_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  store text not null, rec_id text not null, version bigint not null, data jsonb not null,
  replaced_at timestamptz not null default now()
);
create index if not exists sync_history_user on sync_history (user_id, replaced_at desc);

-- ========== Treinamento ==========
create table if not exists exercises (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  name text not null check (length(name) between 1 and 200), muscle_group text not null,
  secondary text, type text, equipment text,
  implements int not null default 1 check (implements in (1,2)), unilateral boolean not null default false,
  measure text not null default 'reps' check (measure in ('reps','seg')), notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists trainings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null, workout_type text not null, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, date, workout_type), unique (user_id, id)
);
-- um exercício realizado num treino. Nome, grupo e convenção de carga são cópias do momento do registro
-- (mudar a biblioteca não altera o histórico; por isso exercise_id não é chave estrangeira).
create table if not exists training_entries (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  training_id uuid not null, exercise_id text not null, name text not null, muscle_group text not null,
  mult numeric not null check (mult > 0), unilateral boolean not null default false, measure text not null default 'reps',
  rir numeric check (rir between 0 and 10), notes text, client_created bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, training_id) references trainings (user_id, id) on delete cascade
);
create index if not exists training_entries_training on training_entries (user_id, training_id);
create table if not exists sets (
  user_id uuid not null references auth.users(id) on delete cascade, entry_id text not null,
  set_number int not null check (set_number between 1 and 30),
  load_kg numeric not null check (load_kg between 0 and 500), reps int not null check (reps between 1 and 600),
  primary key (user_id, entry_id, set_number),
  foreign key (user_id, entry_id) references training_entries (user_id, id) on delete cascade
);

-- ========== Alimentação ==========
create table if not exists foods (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  name text not null check (length(name) between 1 and 200), prep text, unit text not null check (unit in ('g','ml','un')),
  ref numeric not null check (ref > 0), unit_g numeric, kcal numeric, protein numeric, carbs numeric, fat numeric, fiber numeric,
  source text, estimate boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create table if not exists meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null, time text not null, meal_type text not null, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, date, meal_type, time), unique (user_id, id)
);
-- valores nutricionais gravados como estavam no consumo
create table if not exists meal_items (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  meal_id uuid not null, food_id text not null, name text not null,
  qty numeric not null check (qty > 0), unit text not null check (unit in ('g','ml','un')),
  kcal numeric, protein numeric, carbs numeric, fat numeric, fiber numeric, notes text,
  client_created bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id),
  foreign key (user_id, meal_id) references meals (user_id, id) on delete cascade
);
create index if not exists meal_items_meal on meal_items (user_id, meal_id);

-- ========== Metas e configurações ==========
create table if not exists goals (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null, effective date not null,
  kcal numeric not null, protein numeric not null, carbs numeric not null, fat numeric not null, fiber numeric not null,
  freq numeric not null, weekly_sets numeric not null, weight numeric not null, body_fat numeric not null,
  updated_at timestamptz not null default now(), primary key (user_id, id)
);
create table if not exists shortcuts (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  name text not null, meal_type text not null, time text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  updated_at timestamptz not null default now(), primary key (user_id, id)
);
create table if not exists settings (
  user_id uuid not null references auth.users(id) on delete cascade, key text not null, value jsonb not null,
  updated_at timestamptz not null default now(), primary key (user_id, key)
);

-- ========== Acompanhamento corporal ==========
create table if not exists acompanhamento_corporal (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  data_avaliacao date not null,
  peso_kg numeric not null check (peso_kg > 0 and peso_kg <= 400),
  imc numeric not null check (imc between 5 and 100),
  gordura_percentual numeric not null check (gordura_percentual between 2 and 75),
  taxa_muscular_percentual numeric not null check (taxa_muscular_percentual between 5 and 100),
  observacoes text, client_created bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists acompanhamento_corporal_data on acompanhamento_corporal (user_id, data_avaliacao);

-- ========== Gasto energético: musculação (campos novos) e cardio/corrida ==========
alter table training_entries add column if not exists dur_min numeric check (dur_min > 0 and dur_min <= 600);
alter table training_entries add column if not exists rest_s int check (rest_s between 0 and 900);
alter table training_entries add column if not exists effort text check (effort in ('leve','moderado','vigoroso'));
-- estimativa no momento do registro (MET, código, peso usado, minutos, kcal), para auditoria
alter table training_entries add column if not exists est jsonb;
create table if not exists cardio (
  user_id uuid not null references auth.users(id) on delete cascade, id text not null,
  date date not null, modality text not null check (modality in ('corrida','caminhada','bicicleta','outra')),
  distance_km numeric check (distance_km > 0 and distance_km <= 500),
  -- coluna legada: preservada apenas para não apagar dados antigos; o painel não a utiliza
  pace_s_km numeric check (pace_s_km > 0 and pace_s_km <= 6000),
  duration_min numeric not null check (duration_min > 0 and duration_min <= 1440),
  speed_kmh numeric, effort text check (effort in ('leve','moderado','vigoroso')),
  route text check (route in ('rua','esteira','pista','outro')), notes text,
  kcal_manual numeric check (kcal_manual > 0 and kcal_manual <= 20000), use_value text not null default 'auto' check (use_value in ('auto','manual','estimate')),
  kcal_estimated numeric, kcal_used numeric, kcal_source text check (kcal_source in ('manual','estimativa')),
  met numeric, weight_kg numeric, client_created bigint not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (user_id, id),
  constraint cardio_modality_distance_check check (modality = 'outra' or distance_km is not null)
);
-- Migração de instalações anteriores: a regra antiga exigia pace para algumas modalidades.
alter table if exists cardio drop constraint if exists cardio_check;
-- se a tabela cardio foi criada por uma versão anterior do script, acrescenta as colunas que faltam (não apaga nada)
alter table cardio add column if not exists pace_s_km numeric,
  add column if not exists distance_km numeric, add column if not exists duration_min numeric, add column if not exists speed_kmh numeric,
  add column if not exists effort text, add column if not exists route text, add column if not exists notes text,
  add column if not exists kcal_manual numeric, add column if not exists use_value text not null default 'auto',
  add column if not exists kcal_estimated numeric, add column if not exists kcal_used numeric, add column if not exists kcal_source text,
  add column if not exists met numeric, add column if not exists weight_kg numeric, add column if not exists client_created bigint not null default 0,
  add column if not exists created_at timestamptz not null default now(), add column if not exists updated_at timestamptz not null default now();
create index if not exists cardio_date on cardio (user_id, date);

-- ========== Row Level Security: cada usuário só acessa o que é dele ==========
do $$
declare t text;
begin
  foreach t in array array['profiles','sync_counter','sync_state','sync_history','exercises','trainings','training_entries','sets','foods','meals','meal_items','goals','shortcuts','settings','acompanhamento_corporal','cardio'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists owner_only on %I', t);
    execute format('create policy owner_only on %I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('revoke all on %I from anon', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
  end loop;
end $$;

-- Uma versão anterior deste script não devolvia o cardio aos aparelhos. Se for o caso, renumera os
-- registros de cardio para que todos os aparelhos os baixem de novo (roda só uma vez; nada é apagado).
do $$
declare r record; s bigint;
begin
  if to_regprocedure('record_json(text,text)') is not null and position('from cardio' in pg_get_functiondef(to_regprocedure('record_json(text,text)'))) = 0 then
    for r in select user_id, rec_id from sync_state where store = 'cardio' and not deleted order by user_id, seq loop
      update sync_counter set seq = seq + 1, updated_at = now() where user_id = r.user_id returning seq into s;
      update sync_state set version = version + 1, seq = s, updated_at = now() where user_id = r.user_id and store = 'cardio' and rec_id = r.rec_id;
    end loop;
  end if;
end $$;

-- ========== API: ler um registro no formato do painel ==========
create or replace function record_json(p_store text, p_id text) returns jsonb
language sql stable security invoker set search_path = public as $$
  select case p_store
  when 'exercises' then (select jsonb_build_object('id',id,'name',name,'group',muscle_group,'secondary',secondary,'type',type,'equipment',equipment,'implements',implements,'unilateral',unilateral,'measure',measure,'notes',notes) from exercises where user_id = auth.uid() and id = p_id)
  when 'workouts' then (select jsonb_build_object('id',e.id,'date',t.date,'workout',t.workout_type,'exerciseId',e.exercise_id,'name',e.name,'group',e.muscle_group,'mult',e.mult,'unilateral',e.unilateral,'measure',e.measure,'rir',e.rir,'notes',e.notes,'dur',e.dur_min,'rest',e.rest_s,'effort',e.effort,'est',e.est,'created',e.client_created,
      'loads',(select jsonb_agg(load_kg order by set_number) from sets s where s.user_id = e.user_id and s.entry_id = e.id),
      'reps',(select jsonb_agg(reps order by set_number) from sets s where s.user_id = e.user_id and s.entry_id = e.id))
    from training_entries e join trainings t on t.user_id = e.user_id and t.id = e.training_id where e.user_id = auth.uid() and e.id = p_id)
  when 'foods' then (select jsonb_build_object('id',id,'name',name,'prep',prep,'unit',unit,'ref',ref,'unitG',unit_g,'kcal',kcal,'prot',protein,'carb',carbs,'fat',fat,'fib',fiber,'source',source,'estimate',estimate) from foods where user_id = auth.uid() and id = p_id)
  when 'meals' then (select jsonb_build_object('id',i.id,'date',m.date,'time',m.time,'meal',m.meal_type,'foodId',i.food_id,'name',i.name,'qty',i.qty,'unit',i.unit,'notes',i.notes,'created',i.client_created,
      'n',jsonb_build_object('kcal',i.kcal,'prot',i.protein,'carb',i.carbs,'fat',i.fat,'fib',i.fiber))
    from meal_items i join meals m on m.user_id = i.user_id and m.id = i.meal_id where i.user_id = auth.uid() and i.id = p_id)
  when 'goals' then (select jsonb_build_object('id',id,'effective',effective,'kcal',kcal,'prot',protein,'carb',carbs,'fat',fat,'fib',fiber,'freq',freq,'sets',weekly_sets,'weight',weight,'bf',body_fat) from goals where user_id = auth.uid() and id = p_id)
  when 'shortcuts' then (select jsonb_build_object('id',id,'name',name,'meal',meal_type,'time',time,'items',items) from shortcuts where user_id = auth.uid() and id = p_id)
  when 'body' then (select jsonb_build_object('id',id,'date',data_avaliacao,'weight',peso_kg,'bmi',imc,'bf',gordura_percentual,'muscle',taxa_muscular_percentual,'notes',observacoes,'created',client_created) from acompanhamento_corporal where user_id = auth.uid() and id = p_id)
  when 'cardio' then (select jsonb_build_object('id',id,'date',date,'type',modality,'km',distance_km,'dur',duration_min,'speed',speed_kmh,'effort',effort,'route',route,'notes',notes,'kcal',kcal_manual,'use',use_value,'kcalEst',kcal_estimated,'kcalUsed',kcal_used,'src',kcal_source,'met',met,'kg',weight_kg,'created',client_created) from cardio where user_id = auth.uid() and id = p_id)
  when 'settings' then (select jsonb_build_object('key',key,'value',value) from settings where user_id = auth.uid() and key = p_id)
  end
$$;

-- ========== API: gravar / excluir um registro nas tabelas ==========
create or replace function record_write(p_store text, p_id text, d jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare u uuid := auth.uid(); parent uuid; i int;
begin
  if d is null then
    case p_store
      when 'exercises' then delete from exercises where user_id = u and id = p_id;
      when 'workouts' then delete from training_entries where user_id = u and id = p_id;
      when 'foods' then delete from foods where user_id = u and id = p_id;
      when 'meals' then delete from meal_items where user_id = u and id = p_id;
      when 'goals' then delete from goals where user_id = u and id = p_id;
      when 'shortcuts' then delete from shortcuts where user_id = u and id = p_id;
      when 'settings' then delete from settings where user_id = u and key = p_id;
      when 'body' then delete from acompanhamento_corporal where user_id = u and id = p_id;
      when 'cardio' then delete from cardio where user_id = u and id = p_id;
    end case;
  elsif p_store = 'exercises' then
    insert into exercises (user_id,id,name,muscle_group,secondary,type,equipment,implements,unilateral,measure,notes)
    values (u,p_id,d->>'name',d->>'group',d->>'secondary',d->>'type',d->>'equipment',coalesce((d->>'implements')::int,1),coalesce((d->>'unilateral')::boolean,false),coalesce(d->>'measure','reps'),d->>'notes')
    on conflict (user_id,id) do update set name=excluded.name, muscle_group=excluded.muscle_group, secondary=excluded.secondary, type=excluded.type, equipment=excluded.equipment, implements=excluded.implements, unilateral=excluded.unilateral, measure=excluded.measure, notes=excluded.notes, updated_at=now();
  elsif p_store = 'workouts' then
    if jsonb_array_length(d->'reps') <> jsonb_array_length(d->'loads') or jsonb_array_length(d->'reps') = 0 then raise exception 'séries inválidas'; end if;
    insert into trainings (user_id,date,workout_type) values (u,(d->>'date')::date,d->>'workout')
      on conflict (user_id,date,workout_type) do update set updated_at=now() returning id into parent;
    insert into training_entries (user_id,id,training_id,exercise_id,name,muscle_group,mult,unilateral,measure,rir,notes,client_created,dur_min,rest_s,effort,est)
    values (u,p_id,parent,d->>'exerciseId',d->>'name',d->>'group',(d->>'mult')::numeric,coalesce((d->>'unilateral')::boolean,false),coalesce(d->>'measure','reps'),(d->>'rir')::numeric,d->>'notes',coalesce((d->>'created')::bigint,0),(d->>'dur')::numeric,(d->>'rest')::int,d->>'effort',nullif(d->'est','null'::jsonb))
    on conflict (user_id,id) do update set training_id=excluded.training_id, exercise_id=excluded.exercise_id, name=excluded.name, muscle_group=excluded.muscle_group, mult=excluded.mult, unilateral=excluded.unilateral, measure=excluded.measure, rir=excluded.rir, notes=excluded.notes,
      dur_min=case when d ? 'dur' then excluded.dur_min else training_entries.dur_min end,
      rest_s=case when d ? 'rest' then excluded.rest_s else training_entries.rest_s end,
      effort=case when d ? 'effort' then excluded.effort else training_entries.effort end,
      est=case when d ? 'est' then excluded.est else training_entries.est end, updated_at=now();
    delete from sets where user_id = u and entry_id = p_id;
    for i in 0 .. jsonb_array_length(d->'reps') - 1 loop
      insert into sets values (u,p_id,i+1,(d->'loads'->>i)::numeric,(d->'reps'->>i)::int);
    end loop;
  elsif p_store = 'foods' then
    insert into foods (user_id,id,name,prep,unit,ref,unit_g,kcal,protein,carbs,fat,fiber,source,estimate)
    values (u,p_id,d->>'name',d->>'prep',d->>'unit',(d->>'ref')::numeric,(d->>'unitG')::numeric,(d->>'kcal')::numeric,(d->>'prot')::numeric,(d->>'carb')::numeric,(d->>'fat')::numeric,(d->>'fib')::numeric,d->>'source',coalesce((d->>'estimate')::boolean,false))
    on conflict (user_id,id) do update set name=excluded.name, prep=excluded.prep, unit=excluded.unit, ref=excluded.ref, unit_g=excluded.unit_g, kcal=excluded.kcal, protein=excluded.protein, carbs=excluded.carbs, fat=excluded.fat, fiber=excluded.fiber, source=excluded.source, estimate=excluded.estimate, updated_at=now();
  elsif p_store = 'meals' then
    insert into meals (user_id,date,time,meal_type) values (u,(d->>'date')::date,d->>'time',d->>'meal')
      on conflict (user_id,date,meal_type,time) do update set updated_at=now() returning id into parent;
    insert into meal_items (user_id,id,meal_id,food_id,name,qty,unit,kcal,protein,carbs,fat,fiber,notes,client_created)
    values (u,p_id,parent,d->>'foodId',d->>'name',(d->>'qty')::numeric,d->>'unit',(d->'n'->>'kcal')::numeric,(d->'n'->>'prot')::numeric,(d->'n'->>'carb')::numeric,(d->'n'->>'fat')::numeric,(d->'n'->>'fib')::numeric,d->>'notes',coalesce((d->>'created')::bigint,0))
    on conflict (user_id,id) do update set meal_id=excluded.meal_id, food_id=excluded.food_id, name=excluded.name, qty=excluded.qty, unit=excluded.unit, kcal=excluded.kcal, protein=excluded.protein, carbs=excluded.carbs, fat=excluded.fat, fiber=excluded.fiber, notes=excluded.notes, updated_at=now();
  elsif p_store = 'goals' then
    insert into goals (user_id,id,effective,kcal,protein,carbs,fat,fiber,freq,weekly_sets,weight,body_fat)
    values (u,p_id,(d->>'effective')::date,(d->>'kcal')::numeric,(d->>'prot')::numeric,(d->>'carb')::numeric,(d->>'fat')::numeric,(d->>'fib')::numeric,(d->>'freq')::numeric,(d->>'sets')::numeric,(d->>'weight')::numeric,(d->>'bf')::numeric)
    on conflict (user_id,id) do update set effective=excluded.effective, kcal=excluded.kcal, protein=excluded.protein, carbs=excluded.carbs, fat=excluded.fat, fiber=excluded.fiber, freq=excluded.freq, weekly_sets=excluded.weekly_sets, weight=excluded.weight, body_fat=excluded.body_fat, updated_at=now();
  elsif p_store = 'shortcuts' then
    insert into shortcuts (user_id,id,name,meal_type,time,items) values (u,p_id,d->>'name',d->>'meal',d->>'time',d->'items')
    on conflict (user_id,id) do update set name=excluded.name, meal_type=excluded.meal_type, time=excluded.time, items=excluded.items, updated_at=now();
  elsif p_store = 'body' then
    insert into acompanhamento_corporal (user_id,id,data_avaliacao,peso_kg,imc,gordura_percentual,taxa_muscular_percentual,observacoes,client_created)
    values (u,p_id,(d->>'date')::date,(d->>'weight')::numeric,(d->>'bmi')::numeric,(d->>'bf')::numeric,(d->>'muscle')::numeric,d->>'notes',coalesce((d->>'created')::bigint,0))
    on conflict (user_id,id) do update set data_avaliacao=excluded.data_avaliacao, peso_kg=excluded.peso_kg, imc=excluded.imc, gordura_percentual=excluded.gordura_percentual, taxa_muscular_percentual=excluded.taxa_muscular_percentual, observacoes=excluded.observacoes, updated_at=now();
  elsif p_store = 'cardio' then
    insert into cardio (user_id,id,date,modality,distance_km,duration_min,speed_kmh,effort,route,notes,kcal_manual,use_value,kcal_estimated,kcal_used,kcal_source,met,weight_kg,client_created)
    values (u,p_id,(d->>'date')::date,coalesce(d->>'type',d->>'modality'),coalesce(d->>'km',d->>'distanceKm')::numeric,coalesce(d->>'dur',d->>'durationMin')::numeric,(d->>'speed')::numeric,d->>'effort',d->>'route',d->>'notes',(d->>'kcal')::numeric,coalesce(d->>'use','auto'),(d->>'kcalEst')::numeric,(d->>'kcalUsed')::numeric,d->>'src',(d->>'met')::numeric,(d->>'kg')::numeric,coalesce((d->>'created')::bigint,0))
    on conflict (user_id,id) do update set date=excluded.date, modality=excluded.modality, distance_km=excluded.distance_km, duration_min=excluded.duration_min, speed_kmh=excluded.speed_kmh, effort=excluded.effort, route=excluded.route, notes=excluded.notes, kcal_manual=excluded.kcal_manual, use_value=excluded.use_value, kcal_estimated=excluded.kcal_estimated, kcal_used=excluded.kcal_used, kcal_source=excluded.kcal_source, met=excluded.met, weight_kg=excluded.weight_kg, updated_at=now();
  elsif p_store = 'settings' then
    insert into settings (user_id,key,value) values (u,p_id,d->'value')
    on conflict (user_id,key) do update set value=excluded.value, updated_at=now();
  end if;
  -- remove cabeçalhos de treino/refeição que ficaram vazios
  if p_store = 'workouts' then delete from trainings t where t.user_id = u and not exists (select 1 from training_entries e where e.user_id = u and e.training_id = t.id); end if;
  if p_store = 'meals' then delete from meals m where m.user_id = u and not exists (select 1 from meal_items i where i.user_id = u and i.meal_id = m.id); end if;
end $$;

-- ========== API: enviar mudanças (com controle de concorrência) ==========
-- op: { key, op_id, store, id, data|null, base_version }
create or replace function sync_push(p_ops jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare u uuid := auth.uid(); o jsonb; st sync_state%rowtype; cur jsonb; v bigint; s bigint; d jsonb; found_st boolean; res jsonb := '[]'::jsonb;
begin
  if u is null then raise exception 'não autenticado' using errcode = '42501'; end if;
  insert into sync_counter (user_id) values (u) on conflict do nothing;
  for o in select * from jsonb_array_elements(p_ops) loop
    begin
      -- o bloqueio desta linha enfileira gravações simultâneas do mesmo usuário
      select seq into s from sync_counter where user_id = u for update;
      select * into st from sync_state where user_id = u and store = o->>'store' and rec_id = o->>'id';
      found_st := found;
      v := case when found_st then st.version else 0 end;
      d := case when jsonb_typeof(o->'data') = 'object' then o->'data' end;
      cur := record_json(o->>'store', o->>'id');
      if found_st and st.last_op = o->>'op_id' then          -- reenvio de operação já aplicada
        res := res || jsonb_build_object('key',o->>'key','status','ok','version',v);
      elsif v <> (o->>'base_version')::bigint then
        if (d is null and (not found_st or st.deleted)) or (d is not null and cur = d) then
          res := res || jsonb_build_object('key',o->>'key','status','ok','version',v);
        else
          res := res || jsonb_build_object('key',o->>'key','status','conflict','version',v,'server',cur);
        end if;
      else
        if cur is not null then insert into sync_history (user_id,store,rec_id,version,data) values (u,o->>'store',o->>'id',v,cur); end if;
        perform record_write(o->>'store', o->>'id', d);
        s := s + 1; v := v + 1;
        update sync_counter set seq = s, updated_at = now() where user_id = u;
        insert into sync_state (user_id,store,rec_id,version,seq,deleted,last_op)
          values (u,o->>'store',o->>'id',v,s,d is null,o->>'op_id')
          on conflict (user_id,store,rec_id) do update set version=excluded.version, seq=excluded.seq, deleted=excluded.deleted, last_op=excluded.last_op, updated_at=now();
        res := res || jsonb_build_object('key',o->>'key','status','ok','version',v);
      end if;
    exception when others then
      res := res || jsonb_build_object('key',o->>'key','status','error','message',sqlerrm);
    end;
  end loop;
  return res;
end $$;

-- ========== API: baixar o que mudou desde a última sincronização ==========
create or replace function sync_pull(p_since bigint, p_limit int default 500) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare u uuid := auth.uid(); res jsonb; last bigint; n int; lim int := least(greatest(p_limit,1),1000);
begin
  if u is null then raise exception 'não autenticado' using errcode = '42501'; end if;
  insert into profiles (user_id, email, name) values (u, auth.jwt()->>'email', split_part(coalesce(auth.jwt()->>'email',''),'@',1)) on conflict do nothing;
  select coalesce(jsonb_agg(jsonb_build_object('store',c.store,'id',c.rec_id,'version',c.version,'data',case when c.deleted then null else record_json(c.store,c.rec_id) end) order by c.seq), '[]'::jsonb), max(c.seq), count(*)
    into res, last, n
    from (select * from sync_state where user_id = u and seq > p_since order by seq limit lim) c;
  return jsonb_build_object('v', 3, 'seq', coalesce(last, p_since), 'more', n = lim, 'changes', res);
end $$;

revoke execute on function record_json(text,text), record_write(text,text,jsonb), sync_push(jsonb), sync_pull(bigint,int) from public, anon;
grant execute on function record_json(text,text), record_write(text,text,jsonb), sync_push(jsonb), sync_pull(bigint,int) to authenticated;

-- ========== Tempo real: avisa os aparelhos quando algo muda ==========
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'sync_counter') then
    alter publication supabase_realtime add table sync_counter;
  end if;
end $$;

