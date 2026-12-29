const $ = id => document.getElementById(id);
let registering = false;
let session = JSON.parse(sessionStorage.getItem('session') || 'null');

async function api(action, body) {
  const res = await fetch(`/.netlify/functions/api?action=${action}`, {
    method: body ? 'POST' : 'GET',
    headers: session ? { Authorization: `Bearer ${session.token}` } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && session) logout();
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

const say = t => { $('msg').textContent = t; };

function render() {
  const admin = session?.role === 'admin';
  $('auth').hidden = !!session;
  $('userbar').hidden = !session;
  $('list').hidden = !session;
  $('apply').hidden = !session || admin;
  if (!session) return;
  $('who').textContent = `${session.name} (${session.role})`;
  $('listTitle').textContent = admin ? 'All requests' : 'My requests';
  $('actHead').hidden = !admin;
  load().catch(e => say(e.message));
}

async function load() {
  const rows = await api('leaves');
  $('rows').replaceChildren(...rows.map(r => {
    const tr = document.createElement('tr');
    // textContent keeps user input from running as HTML
    [r.name, r.leave_type, r.from_date, r.to_date, r.reason, r.status].forEach((v, i) => {
      const td = tr.insertCell();
      td.textContent = v;
      if (i === 5) td.className = r.status;
    });
    if (session.role === 'admin') {
      const cell = tr.insertCell();
      if (r.status === 'Pending') {
        for (const [label, status, cls] of [['Approve', 'Approved', 'approve'], ['Reject', 'Rejected', 'reject']]) {
          const b = document.createElement('button');
          b.textContent = label;
          b.className = cls;
          b.onclick = async () => {
            try { await api('decide', { id: r.id, status }); say(`Request ${status.toLowerCase()}`); await load(); }
            catch (e) { say(e.message); }
          };
          cell.append(b);
        }
      }
    }
    return tr;
  }));
}

function logout() {
  session = null;
  sessionStorage.removeItem('session');
  $('rows').replaceChildren();
  render();
}

$('logout').onclick = () => { say(''); logout(); };

$('toggle').onclick = e => {
  e.preventDefault();
  registering = !registering;
  $('nameRow').hidden = !registering;
  $('authTitle').textContent = $('authBtn').textContent = registering ? 'Register' : 'Log in';
  $('toggle').textContent = registering ? 'Have an account? Log in' : 'New here? Register';
  say('');
};

function onSubmit(formId, handler) {
  $(formId).onsubmit = async e => {
    e.preventDefault();
    const form = e.target, button = form.querySelector('button');
    button.disabled = true;
    try { await handler(Object.fromEntries(new FormData(form)), form); }
    catch (err) { say(err.message); }
    button.disabled = false;
  };
}

onSubmit('authForm', async (data, form) => {
  if (registering) {
    await api('register', data);
    $('toggle').click();
    say('Registered. Now log in.');
  } else {
    session = await api('login', data);
    sessionStorage.setItem('session', JSON.stringify(session));
    form.reset();
    say('');
    render();
  }
});

onSubmit('leaveForm', async (data, form) => {
  await api('apply', data);
  form.reset();
  say('Leave request submitted');
  await load();
});

render();
