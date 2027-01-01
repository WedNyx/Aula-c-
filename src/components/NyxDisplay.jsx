import { NyxVivo } from "./NyxVivo.jsx";

// Um único ponto de decisão para toda a plataforma: o corpo oficial do Nyx é o NyxVivo.
// Skins, avisos Lunar/Eclipse e acessórios são variações desse mesmo corpo.
export function NyxDisplay({ gear, onInteract, ...props }) {
  return <NyxVivo {...props} gear={gear} onInteract={onInteract} />;
}
