import { polishDraft } from '../src/lib/style';
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.error('FAIL', m); } };
const body = ['Hola Ana,', 'Vi tu trabajo en automatización de procesos con IA en Acme y me pareció muy interesante por el enfoque que le diste a la operación.', 'Yo trabajo en proyectos parecidos en Rosario y encontré varios puntos en común con lo que publicaste hace poco sobre agentes.', 'Estoy armando una red de personas que aplican IA en empresas de la región para intercambiar aprendizajes concretos.', '¿Te copa que charlemos 20 minutos esta semana?'].join(' ');
const p = polishDraft(null, body, { channel: 'linkedin', lang: 'es', signature: 'Javier', keep: ['Ana', 'Acme'] });
ok(p.body.length <= 300, `fits the LinkedIn limit (${p.body.length})`);
ok(/\?\s*$/.test(p.body), 'still ends with the question');
console.log(fails ? `${fails} FAILED` : 'OK linkedin-question');
process.exit(fails ? 1 : 0);
