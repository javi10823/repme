/** Does this person look Spanish-speaking? Used to write the message in Spanish when searching in an English-speaking country (e.g. Miami), where the place alone says "English".
 *  Pure and free. Signals: a given name that is clearly Hispanic (names shared with English, like Daniel or Julia, are left out on purpose), a Hispanic surname ending, or Spanish words in the
 *  role/organization the person publishes. Not infallible: the user can edit the draft. */
const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').replace(/\s+/g, ' ').trim();
const FIRST = new Set(('juan jose carlos luis miguel jorge pedro pablo diego javier andres fernando ricardo roberto eduardo edgardo alejandro alberto sergio manuel rafael francisco antonio oscar hector raul ramon gustavo guillermo ' +
  'nicolas santiago sebastian mateo matias agustin ignacio federico facundo gonzalo hugo julio cesar felipe tomas esteban emilio enrique ernesto fabian german gerardo jaime joaquin jesus rodrigo salvador armando arturo alvaro ' +
  'ezequiel maximiliano emiliano leandro lautaro bautista benjamin cristobal florencio horacio humberto ismael lisandro marcelo mauricio nestor norberto osvaldo patricio ruben walter wilfredo ' +
  'maria ana carmen lucia paula marta carolina claudia daniela fernanda gabriela isabel karina lorena mariana natalia patricia rosa silvia valeria veronica viviana camila florencia agustina romina soledad silvana mercedes ' +
  'graciela liliana monica norma alicia cecilia constanza magdalena pilar rocio beatriz belen dolores esperanza guadalupe jimena milagros noelia pamela ximena yamila luciana macarena micaela abril ailen antonella').split(' '));
const SURNAME_END = /(ez|az|oz|iz|uez|ero|era|illo|illa|ales|ado|edo|eda|ana|ano|ino|ina)$/;
const ES_WORDS = /\b(de|con|en|para|del|las|los|una|su|nuestro|nuestra|empresas?|desarrollo|consultor[ia]?|automatizaci[oó]n|soluciones|gerente|director[a]?|fundador[a]?|ingenier[oa])\b|ci[oó]n\b/;

export function looksHispanic(p: { name: string; role?: string | null; organization?: string | null }): boolean {
  const parts = strip(p.name).split(' ').filter(w => w.length > 1); if (!parts.length) return false;
  if (FIRST.has(parts[0])) return true;
  const last = parts[parts.length - 1];
  if (parts.length > 1 && last.length > 4 && /(ez|az|oz|iz)$/.test(last)) return true; // Hispanic surname endings that English names almost never have
  const text = ` ${strip(`${p.role ?? ''} ${p.organization ?? ''}`)} `;
  return ES_WORDS.test(text) && !/\b(and|the|of|for|with)\b/.test(text);
}
