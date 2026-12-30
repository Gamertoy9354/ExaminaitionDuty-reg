select string_agg(k || '=' || h, E'\n' order by k) f from (
  select 'functions' k, md5(string_agg(regexp_replace(pg_get_functiondef(p.oid), '\s+', ' ', 'g') || coalesce((select string_agg(a::text, ',' order by a::text) from unnest(p.proacl) a where a::text ~ '^(anon|authenticated)?='), ''), '|' order by n.nspname, p.proname)) h
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','private') and p.proname <> 'wake'
  union all select 'policies', md5(string_agg(tablename || policyname || cmd || roles::text || coalesce(qual,'') || coalesce(with_check,''), '|' order by tablename, policyname)) from pg_policies where schemaname = 'public'
  union all select 'columns', md5(string_agg(table_name || column_name || data_type || is_nullable || coalesce(column_default,''), '|' order by table_name, ordinal_position)) from information_schema.columns where table_schema = 'public'
  union all select 'constraints', md5(string_agg(conrelid::regclass::text || pg_get_constraintdef(oid), '|' order by conrelid::regclass::text, pg_get_constraintdef(oid))) from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'indexes', md5(string_agg(indexdef, '|' order by indexdef)) from pg_indexes where schemaname = 'public'
  union all select 'grants', md5(string_agg(grantee || table_name || privilege_type, '|' order by grantee, table_name, privilege_type)) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated') and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')
  union all select 'columngrants', md5(string_agg(grantee || table_name || column_name || privilege_type, '|' order by grantee, table_name, column_name, privilege_type)) from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon','authenticated') and privilege_type in ('SELECT','INSERT','UPDATE')
  union all select 'rls', md5(string_agg(relname || relrowsecurity, '|' order by relname)) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'
  union all select 'triggers', md5(string_agg(pg_get_triggerdef(oid), '|' order by pg_get_triggerdef(oid))) from pg_trigger where not tgisinternal and tgrelid::regclass::text !~ '\.'
) x;
