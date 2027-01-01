// Pets animados. Um pet novo é uma pasta de desenhos em public/pets/<id>/, um arquivo como gato.js e uma linha aqui.
// Uma variação (outro tipo de gato, por exemplo) usa a mesma coreografia com outros desenhos.
import { GATO } from './gato.js';
import { CACHORRO } from './cachorro.js';

export const TELA = { w: 420, h: 560, chao: 535 };
export const PETS_ANIMADOS = { gato: GATO, cachorro: CACHORRO };
