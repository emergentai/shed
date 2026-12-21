// SPDX-License-Identifier: MIT (see sdk/LICENSE). Integrations (beta), part of /_shed/sdk.js. Only builds links: nothing goes to Shed.
//
//   shed.integrations.list()                                   // [{ name: 'whatsapp', label: 'WhatsApp' }]
//   shed.integrations.whatsapp.open({ to: '+91 98765 43210', text: 'Your task is due Friday' }); // from a click
//   shed.integrations.whatsapp.open({ text });                 // no one named: WhatsApp's chat picker, groups included
//
// open hands the message to the person's own WhatsApp and they tap send.
(function () {
  if (!window.shed) return;
  // Open a link from the click that asked for it. A blocked popup goes in the same tab instead.
  const go = (url) => { const w = window.open(url, '_blank'); if (w) w.opener = null; else location.href = url; };

  // '+91 98765 43210', '0091…', '098765 43210' with country '91' -> '919876543210'. null when it can't be a number.
  function number(raw, country) {
    const s = String(raw ?? '').trim().replace(/[^\d+]/g, '');
    let d = s.replace(/\D/g, '');
    if (s.startsWith('+')) { /* has its country code */ } else if (s.startsWith('00')) d = d.slice(2);
    else {
      const cc = String(country ?? '').replace(/\D/g, '');
      if (cc && !(d.startsWith(cc) && d.length >= 11)) d = cc + d.replace(/^0+/, '');
      else if (!cc && d.length < 11) return null; // no country code anywhere
    }
    return /^[1-9]\d{7,14}$/.test(d) ? d : null;
  }

  const whatsapp = {
    label: 'WhatsApp',
    number,
    link({ to, text = '', country } = {}) {
      const q = text ? '?text=' + encodeURIComponent(String(text)) : '';
      if (to === undefined || to === null || String(to).trim() === '') return 'https://wa.me/' + (q || '?text=');
      const n = number(to, country);
      if (!n) throw new Error(`That isn't a WhatsApp number: ${to}. Write it with its country code, like +91 98765 43210.`);
      return `https://wa.me/${n}${q}`;
    },
    open(opts = {}) {
      const url = whatsapp.link(opts);
      go(url);
      return url;
    },
  };

  const all = { whatsapp };
  window.shed.integrations = { list: () => Object.entries(all).map(([name, x]) => ({ name, label: x.label })), ...all };
})();
