-- Día y hora de la reunión detectada en Google Calendar (Seguimientos, etapa 4). Opcional: sin esta columna todo funciona, solo no se guarda la fecha.
alter table repme_opportunities add column if not exists meeting_at timestamptz;
