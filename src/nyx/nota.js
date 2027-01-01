// Como o Nyx reage a uma nota: gabaritou, foi bem, passou ou foi mal.
export function reacaoDaNota(nota, maximo = 100) {
  const p = maximo > 0 ? (Number(nota) || 0) / maximo * 100 : 0;
  return p >= 100 ? 'superfeliz' : p >= 75 ? 'comemorar' : p >= 60 ? 'sorrir' : 'triste';
}
