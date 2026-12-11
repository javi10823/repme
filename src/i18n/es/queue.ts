// Spanish is the source of truth: English must define exactly the same keys (checked by tsc).
// Work queue of the Opportunities screen (list on the left, "one person at a time").
export const queue = {
  "opps.queue.label": "Tu cola de trabajo",
  "opps.queue.keys": "Usa J y K para moverte por la lista.",
  "opps.queue.follow": "Seguimiento",
  "opps.queue.todo": "Por contactar",
  "opps.queue.count": "{label} · {n}",
  "opps.queue.rejected_one": "Ver {count} evaluada que no recomendamos",
  "opps.queue.rejected_other": "Ver {count} evaluadas que no recomendamos",
  "opps.queue.skippedLink_one": "Ver {count} persona que saltaste",
  "opps.queue.skippedLink_other": "Ver {count} personas que saltaste",
  "opps.chip.ready": "Listo para enviar",
  "opps.chip.follow": "Toca seguimiento",
  "opps.chip.noChannel": "Sin canal",
  "opps.others.title": "Evaluadas que no recomendamos",
  "opps.others.intro": "RepMe también evaluó a estas personas. Este es el motivo por el que no las recomienda.",
  "opps.others.skipped": "Personas que saltaste",
  "opps.others.empty": "No hay otras personas evaluadas en esta búsqueda.",
  "opps.others.back": "Volver a la cola",
} as const;
