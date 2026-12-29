import { useEffect, useRef, useState } from "react";
import { ChevronDown, LayoutGrid, Menu } from "lucide-react";

export function DashboardSidebar({ ariaLabel, groups, footer, compact = false }) {
  const [closed, setClosed] = useState(() => new Set());

  const toggle = id => setClosed(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  return (
    <aside className={`dashboard-sidebar${compact ? " dashboard-sidebar-compact" : ""}`} aria-label={ariaLabel}>
      <div className="dashboard-sidebar-groups">
        {groups.map(group => {
          const isClosed = closed.has(group.id);
          return (
            <section className="dashboard-sidebar-group" key={group.id}>
              {group.onOpen ? (
                // o nome do grupo abre a página com os blocos dele; a setinha só recolhe a lista
                <div className="dashboard-sidebar-heading-row" data-tour-grupo={isClosed ? group.id : undefined}>
                  <button
                    type="button"
                    className={`dashboard-sidebar-open${group.active ? " active" : ""}`}
                    aria-current={group.active ? "page" : undefined}
                    title={`Ver tudo de ${group.label}`}
                    onClick={group.onOpen}
                  >
                    <LayoutGrid size={14} aria-hidden="true" />
                    <span>{group.label}</span>
                  </button>
                  <button
                    type="button"
                    className="dashboard-sidebar-fold"
                    aria-expanded={!isClosed}
                    aria-label={`Lista de ${group.label}`}
                    onClick={() => toggle(group.id)}
                  >
                    <span aria-hidden="true">{isClosed ? "⌄" : "⌃"}</span>
                  </button>
                </div>
              ) : (
              <button
                type="button"
                className="dashboard-sidebar-heading"
                aria-expanded={!isClosed}
                onClick={() => toggle(group.id)}
              >
                <span>{group.label}</span>
                <span aria-hidden="true">{isClosed ? "⌄" : "⌃"}</span>
              </button>
              )}
              {!isClosed && (
                <div className="dashboard-sidebar-items">
                  {group.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      className={`dashboard-sidebar-item${item.active ? " active" : ""}`}
                      onClick={item.onClick}
                      disabled={item.disabled}
                      data-tour={item.tour}
                      data-tour-prof={item.teacherTour}
                      aria-current={item.active ? "page" : undefined}
                    >
                      {item.icon && <span className="dashboard-sidebar-icon" aria-hidden="true">{item.icon}</span>}
                      <span>{item.label}</span>
                      {item.badge != null && <span className="dashboard-sidebar-badge">{item.badge}</span>}
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {footer && <div className="dashboard-sidebar-footer">{footer}</div>}
    </aside>
  );
}

// celular: um botão com o nome da área aberta. A lista completa, separada nos mesmos grupos do
// menu lateral, só aparece ao tocar (antes eram 14 botões numa faixa que rolava para o lado).
export function DashboardMobileNav({ ariaLabel, groups }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const items = groups.flatMap(group => group.items);
  const current = items.find(item => item.active) || items[0];
  const hasNews = items.some(item => item !== current && item.badge != null);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (event.key === "Escape" || (event.type === "pointerdown" && !rootRef.current?.contains(event.target))) setOpen(false); };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("pointerdown", close); };
  }, [open]);
  return (
    <nav ref={rootRef} className="menu-celular" aria-label={ariaLabel}>
      <button type="button" className="menu-celular-botao" aria-expanded={open} aria-label={`Abrir menu. Área atual: ${current.label}`}
        data-tour-menu={items.map(item => item.teacherTour).filter(Boolean).join(" ")} data-tour-dica="No celular, fica no menu do topo."
        onClick={() => setOpen(value => !value)}>
        <Menu size={19} aria-hidden="true" />
        <span className="nome">{current.mobileLabel || current.label}</span>
        {hasNews && !open && <span className="menu-celular-aviso" aria-hidden="true" />}
        <ChevronDown className="seta" size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="menu-celular-lista">
          {groups.map(group => (
            <section key={group.id}>
              <h2>{group.label}</h2>
              <div>
                {group.items.map(item => (
                  <button key={item.id} type="button" className={item.active ? "active" : ""} aria-current={item.active ? "page" : undefined}
                    disabled={item.disabled} onClick={() => { setOpen(false); item.onClick(); }}>
                    {item.icon}
                    <span>{item.mobileLabel || item.label}</span>
                    {item.badge != null && <span className="dashboard-mobile-badge">{item.badge}</span>}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </nav>
  );
}
