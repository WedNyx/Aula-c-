// 🎁 presente misterioso do dia: recompensa por concluir a atividade, 1x por dia.
// Quem sorteia e salva é o openGift (App.jsx); aqui é só o botão e o resultado.
export function PresenteDoDia({ presente, style }) {
  if (!presente) return null;
  const { sorteado, disponivel, abrir } = presente;
  if (disponivel) return (
    <button type="button" onClick={abrir} className="pop" title="Um presente por dia pra quem conclui a atividade!"
      style={{ margin:"18px auto 0", display:"block", background:"linear-gradient(135deg,#3b0764,#1e1b4b)", border:"2px dashed #a855f7", borderRadius:18, padding:"14px 26px", cursor:"pointer", boxShadow:"0 0 26px #a855f733", ...style }}>
      <span aria-hidden="true" style={{ fontSize:42, display:"inline-block", animation:"gift-wiggle 1.6s ease-in-out infinite" }}>🎁</span>
      <span style={{ display:"block", color:"#e9d5ff", fontWeight:900, fontSize:14, marginTop:4 }}>Presente misterioso do dia — toque pra abrir!</span>
    </button>
  );
  if (!sorteado) return null;
  return (
    <div className="pop" role="status" style={{ margin:"18px auto 0", maxWidth:340, boxSizing:"border-box", textAlign:"center", background:`linear-gradient(135deg, ${sorteado.color}22, ${sorteado.color}0a)`, border:`2px solid ${sorteado.color}`, borderRadius:18, padding:"18px 20px", boxShadow:`0 0 34px ${sorteado.color}44`, ...style }}>
      <div aria-hidden="true" style={{ fontSize:46 }}>{sorteado.emoji}</div>
      <p style={{ color:sorteado.color, fontWeight:900, fontSize:17, margin:"6px 0 2px" }}>{sorteado.label}!</p>
      <p style={{ color:"var(--texto)", fontWeight:800, fontSize:15, margin:0 }}>+{sorteado.pts} pontos do Nyx ✨</p>
    </div>
  );
}
