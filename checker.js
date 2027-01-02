// "Check their week": a free, no sign-up check against Cricket Australia's junior pace bowling guidelines.
// Limits match CA_AGES in app/app.js. Nothing typed here leaves the phone; only "someone used the checker" is counted.
(() => {
  const box = document.getElementById("checker"); if (!box) return;
  const app = box.dataset.app || "app/", where = box.dataset.where || "home";
  const AGES = [["u11", "Under 11", 4, 3], ["11-13", "11–13", 8, 3], ["13-15", "13–15", 12, 3], ["15-17", "15–17", 16, 3], ["17-19", "17–19", 18, 4], ["adult", "19+"]];
  const CA = "https://play.cricket.com.au/community/resources/player-safety/junior-bowling-guidelines/guidelines";
  const st = { age: null, overs: null, days: null }; let counted = false;
  const css = document.createElement("style"); css.textContent = `
  .ck{background:var(--s1);border:1px solid var(--line);border-radius:24px;padding:20px;text-align:left}
  .ck h2{font-size:22px;line-height:1.15;letter-spacing:-.02em;margin:0 0 4px}.ck .cks{color:var(--mut);font-size:15px;line-height:1.4;margin:0 0 14px}
  .ck fieldset{border:0;padding:0;margin:0 0 14px}.ck legend,.ck .ckl{font-weight:700;font-size:15px;padding:0;margin:0 0 8px}
  .ck .cka{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
  .ck .cka button{min-height:48px;border-radius:14px;border:1.5px solid var(--line);background:var(--s2);color:var(--ink);font:700 16px Inter,sans-serif;cursor:pointer;padding:0 4px}
  .ck .cka button[aria-pressed=true]{background:var(--lime);border-color:var(--lime);color:#000}
  .ck .ckr{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px 10px;margin:0 0 14px}.ck .ckr .ckl{margin:0}.ck .ckr output{min-width:38px;text-align:right;font:800 24px/1 'Inter Tight',Inter,sans-serif}
  .ck input[type=range]{grid-column:1/-1;width:100%;height:36px;margin:0;padding:0;accent-color:var(--lime);background:transparent;border:0}
  .ck .ckd{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.ck .ckd button{min-height:46px;border-radius:12px;border:1.5px solid var(--line);background:var(--s2);color:var(--ink);font:700 16px Inter,sans-serif;cursor:pointer;padding:0}.ck .ckd button[aria-pressed=true]{background:var(--lime);border-color:var(--lime);color:#000}
  .ck button:focus-visible{outline:3px solid #A9C8FF;outline-offset:2px}
  .ck .ckout{border-left:4px solid var(--c);padding:2px 0 2px 14px;margin:14px 0 16px}.ck .ckout b{display:block;color:var(--c);font:800 24px/1.15 'Inter Tight',Inter,sans-serif;margin-bottom:6px}.ck .ckout p{margin:0 0 4px;font-size:16px;line-height:1.45;color:var(--ink)}
  .ck .ckb{margin:12px 0}.ck .ckb div{display:flex;justify-content:space-between;align-items:baseline;font-size:15px;margin-bottom:6px}.ck .ckout .ckb b{display:inline;font-size:20px;margin:0;color:var(--ink)}.ck .ckout .ckb.over b{color:#FF7A59}.ck .ckb small{font:500 14px Inter,sans-serif;letter-spacing:0;color:var(--mut)}
  .ck .ckb i{display:block;position:relative;height:14px;border-radius:7px;background:var(--s2);overflow:hidden}.ck .ckb u,.ck .ckb s{position:absolute;top:0;bottom:0;left:0;background:var(--lime)}.ck .ckb.over u{background:#F5C451}.ck .ckb s{background:#FF7A59}.ck .ckb em{position:absolute;top:0;bottom:0;width:3px;margin-left:-1px;background:#fff}
  .ck .ckshare{width:100%;min-height:50px;margin-top:10px;border-radius:999px;border:1.5px solid var(--line);background:transparent;color:var(--ink);font:700 15px Inter,sans-serif;cursor:pointer;padding:0 14px}
  .ck .btn{width:100%}.ck .ckf{color:var(--mut);font-size:13px;line-height:1.4;margin:12px 0 0}.ck .ckf a{color:inherit}`;
  document.head.append(css);
  box.className = "ck";
  box.innerHTML = `<h2>Is your young quick bowling too much?</h2><p class="cks">Check this week in 10 seconds. Free, no sign-up.</p>
  <fieldset><legend>How old are they?</legend><div class="cka">${AGES.map(([k, l]) => `<button type="button" data-age="${k}" aria-pressed="false">${l}</button>`).join("")}</div></fieldset>
  <div class="ckr"><label class="ckl" for="ckov">Most overs they bowled in one day</label><output id="ckovn" for="ckov">–</output><input type="range" id="ckov" min="0" max="30" value="0"></div>
  <fieldset><legend>How many days did they bowl this week?</legend><div class="ckd">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<button type="button" data-day="${d}" aria-pressed="false" aria-label="${d} day${d > 1 ? "s" : ""}">${d}</button>`).join("")}</div></fieldset>
  <div id="ckres" aria-live="polite"></div>`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  function result() {
    const a = AGES.find((x) => x[0] === st.age); if (!a || !st.overs || !st.days) { document.getElementById("ckres").innerHTML = ""; return; } // no verdict until they have answered all three
    const [k, label, match, days] = a; let col = "var(--lime)", head, lines, bars = "", say = "";
    if (k === "adult") { head = "No set limit at 19+"; col = "#6EA8FF"; lines = ["Cricket Australia's junior limits stop at 19. What matters now is sudden jumps.", "Crease learns your usual week and warns you when your overs spike."]; }
    else {
      const o = st.overs - match, d = st.days - days;
      const who = label.replace("Under", "under");
      // The line on each bar is the guideline. Anything past it is over.
      const bar = (name, n, max, unit) => { const top = Math.max(n, max) * 1.15, over = n > max; return `<div class="ckb${over ? " over" : ""}"><div><span>${name}</span><b>${n}<small> of ${max} ${unit}</small></b></div><i><u style="width:${(Math.min(n, max) / top) * 100}%"></u>${over ? `<s style="left:${(max / top) * 100}%;width:${((n - max) / top) * 100}%"></s>` : ""}<em style="left:${(max / top) * 100}%"></em></i></div>`; };
      bars = bar("Biggest day", st.overs, match, "overs") + bar("Bowling days", st.days, days, "days");
      lines = [`The guideline for ${who} is up to ${match} overs in a match and ${plural(days, "bowling day")} a week.`];
      say = `I checked our young quick's week: ${plural(st.overs, "over")} in one day and ${plural(st.days, "bowling day")}. Cricket Australia's guideline for ${who} is up to ${match} overs in a match and ${days} days a week. Check yours free:`;
      if (o > 0 || d > 0) { head = o > 0 ? `${plural(o, "over")} past the guideline` : `${plural(d, "day")} past the guideline`; col = "#FF7A59"; lines.push("Worth a lighter few days, and a chat with their coach."); }
      else if (o === 0 || d === 0) { head = "Right on the limit"; col = "#F5C451"; }
      else { head = "Within the guideline"; lines.push("Nets, school, club and rep all add up. Crease keeps count so it stays that way."); }
    }
    document.getElementById("ckres").innerHTML = `<div class="ckout" style="--c:${col}"><b>${head}</b>${bars}${lines.map((l) => `<p>${l}</p>`).join("")}</div>
    <a class="btn" href="${app}" data-trial="checker">Start 7-day free trial with Premium</a>
    ${say ? '<button type="button" class="ckshare" data-share>Send to a coach or parent</button>' : ""}
    <p class="ckf">No card needed. A guide only, not medical advice. Based on <a href="${CA}" target="_blank" rel="noopener">Cricket Australia's junior pace bowling guidelines</a>, which also limit overs in a row.</p>`;
    st.say = say;
    // The app starts on the right age group. Never change one already picked in the app.
    try { const mine = sessionStorage.getItem("crease-ck") === "1"; if (mine || !localStorage.getItem("crease-caAge")) { localStorage.setItem("crease-caAge", k); sessionStorage.setItem("crease-ck", "1"); } } catch (e) {}
    if (!counted) { counted = true; try { window.Crease && Crease.trackStep("check_week", where); } catch (e) {} }
  }
  // Opens the phone's own share menu. Nothing is sent unless they pick someone.
  async function share(b) {
    const url = "https://creasecricket.app/trial/?ref=weekcheck";
    try { if (navigator.share) return await navigator.share({ text: st.say, url }); } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(st.say + " " + url); b.textContent = "Copied. Paste it in a message"; } catch (e) { b.textContent = "Couldn't copy. Take a screenshot instead"; }
  }
  const press = (sel, b) => box.querySelectorAll(sel).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if ("share" in b.dataset) return share(b);
    if (b.dataset.age) { st.age = b.dataset.age; press("[data-age]", b); }
    if (b.dataset.day) { st.days = Number(b.dataset.day); press("[data-day]", b); }
    result();
  });
  document.getElementById("ckov").addEventListener("input", (e) => { st.overs = Number(e.target.value); document.getElementById("ckovn").textContent = st.overs || "–"; result(); });
})();
// Ask about ad cookies after people have had a look, not before. Nothing loads until they say yes either way.
window.creaseAskLater = (show) => {
  let done = false; const go = () => { if (done) return; done = true; removeEventListener("scroll", sc); show(); };
  const sc = () => { if (scrollY > innerHeight * 1.2) go(); };
  addEventListener("scroll", sc, { passive: true }); setTimeout(go, 25000);
};
