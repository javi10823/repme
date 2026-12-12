-- Enlace para agendar (Calendly, Cal.com…) que se agrega a los mensajes cuando la reunión es por videollamada,
-- y ubicación actual opcional (redondeada a ~1 km) para saber a qué distancia estás de la ciudad de búsqueda.
alter table public.repme_profiles add column if not exists scheduling_url text;
alter table public.repme_profiles add column if not exists device_lat numeric(6,2);
alter table public.repme_profiles add column if not exists device_lon numeric(6,2);
