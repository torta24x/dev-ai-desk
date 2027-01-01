// T-0269 (2027-01-01): the box of the Accounts page where an owner ticks the projects that a view user sees. Nothing is ticked from the start.
//   viewProjectsBox({ el, api }) -> element. It asks the desk only when it is opened.
export function viewProjectsBox({ el, api }) {
  const body = el('div', { className: 'vpbody' }), said = el('p', { className: 'muted' }); said.setAttribute('role', 'status'); let asked = false;
  const draw = (v) => { body.replaceChildren(...v.projects.map((p) => {
    const box = el('input', { type: 'checkbox', checked: p.open }); box.dataset.project = p.name; const row = el('label', { className: 'row' }, box, el('span', { textContent: p.name }));
    box.onchange = async () => { const want = box.checked; box.disabled = true; try { draw(await api('POST', '/api/view-projects', { name: p.name, open: want })); } catch (e) { box.checked = !want; box.disabled = false; said.textContent = `Not saved: ${e.reason || e.message}`; } }; return row;
  })); const n = v.projects.filter((p) => p.open).length; said.textContent = n ? `View users see ${n} of ${v.projects.length} projects: Board, tickets, Activity and Reports.` : 'View users see no project.'; };
  const load = async () => { if (asked) return; asked = true; try { draw(await api('GET', '/api/view-projects')); } catch (e) { asked = false; said.textContent = `Not read: ${e.reason || e.message}`; } };
  const box = el('details', { id: 'viewProjects', className: 'grp' }, el('summary', { textContent: 'What view users see' }), said, body); box.addEventListener('toggle', load); return box;
}
