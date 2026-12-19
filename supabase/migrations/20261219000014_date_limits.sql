-- Datas aceitas: 1900 a 2199. O Postgres também aceita 'infinity' e anos enormes, que o navegador
-- não consegue formatar: um editor mal-intencionado derrubava as telas de todos os membros.
-- Se alguma linha já estiver fora do limite, a migração falha e diz em qual tabela.
DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT k.table_name AS t, k.column_name AS col
    FROM information_schema.columns k
    JOIN information_schema.tables b USING (table_schema, table_name)
    WHERE k.table_schema = 'public' AND b.table_type = 'BASE TABLE'
      AND k.data_type IN ('date', 'timestamp with time zone')
  LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', c.t, c.t || '_' || c.col || '_range');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%I >= ''1900-01-01'' AND %I < ''2200-01-01'')',
      c.t, c.t || '_' || c.col || '_range', c.col, c.col);
  END LOOP;
END $$;

-- O roteiro monta um cartão por dia: um período de séculos travaria a página.
ALTER TABLE public.trips DROP CONSTRAINT IF EXISTS trips_length;
ALTER TABLE public.trips ADD CONSTRAINT trips_length CHECK (end_date - start_date <= 3660);
