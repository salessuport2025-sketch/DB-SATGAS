// Form login Petrol Patrol. Dipakai di pop up tombol Login (beranda) dan di halaman /login/.
// Validasi tetap di server (/api/auth/login → Petrol Patrol); browser hanya meneruskan email dan password.

const $ = (id) => document.getElementById(id);
let lastFocus = null;

export function isLoginOpen() {
  const box = $("login");
  return !!box && !box.hidden;
}

export function openLogin() {
  lastFocus = document.activeElement;
  $("login").hidden = false;
  document.body.classList.add("modal-open");
  $("login-email").focus();
}

export function closeLogin() {
  $("login").hidden = true;
  document.body.classList.remove("modal-open");
  if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
}

// Berhasil login → masuk ke /admin/. Gagal → pesan dari server, kata sandi dikosongkan.
export function bindLoginForm(form) {
  const email = form.elements.email;
  const pw = form.elements.password;
  const submit = form.querySelector('button[type="submit"]');
  const msg = form.querySelector(".login-error");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "";
    submit.disabled = true;
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value.trim(), password: pw.value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Login gagal.");
      // Dari beranda, pindah ke admin dengan riwayat baru supaya Back kembali ke beranda.
      // Dari halaman /login/, ganti halamannya supaya Back tidak kembali ke form login.
      if (location.pathname.startswith("/login")) location.replace("/admin/");
      else location.assign("/admin/");
    } catch (err) {
      msg.textContent = err.message;
      pw.value = "";
      submit.disabled = false;
    }
  });
}
