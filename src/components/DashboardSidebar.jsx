import { useState } from "react";
import { LayoutGrid } from "lucide-react";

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

export function DashboardMobileNav({ ariaLabel, groups }) {
  const items = groups.flatMap(group => group.items.map(item => ({ ...item, groupLabel:group.label })));
  return (
    <nav className="teacher-mobile-tabs dashboard-mobile-nav" aria-label={ariaLabel}>
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          className={item.active ? "active" : ""}
          onClick={item.onClick}
          disabled={item.disabled}
          aria-current={item.active ? "page" : undefined}
          aria-label={`${item.label}, ${item.groupLabel}`}
          title={item.groupLabel}
        >
          {item.icon && <span aria-hidden="true">{item.icon}</span>}
          <span>{item.mobileLabel || item.label}</span>
          {item.badge != null && <span className="dashboard-mobile-badge">{item.badge}</span>}
        </button>
      ))}
    </nav>
  );
}
