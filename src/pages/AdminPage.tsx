import {useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent} from 'react';
import {Link} from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileArchive,
  KeyRound,
  Loader2,
  LogOut,
  Play,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import type {AdminServerInfo} from '../types/server';

interface AuthStatus {
  configured: boolean;
  envManaged: boolean;
  deviceLocked: boolean;
  authorizedDevice: boolean;
}

export function AdminPage() {
  // Keep admin Bearer token strictly in memory (never localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [info, setInfo] = useState<AdminServerInfo | null>(null);
  const [wsUrl, setWsUrl] = useState('wss://ws.example.com');
  const [serverName, setServerName] = useState('ZefirCraft');
  const [motd, setMotd] = useState('');
  const [saveMessage, setSaveMessage] = useState<{type: 'ok' | 'err'; text: string} | null>(null);
  const [saving, setSaving] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showReplaceUpload, setShowReplaceUpload] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [downloadingClient, setDownloadingClient] = useState(false);
  const [startingAutoInstall, setStartingAutoInstall] = useState(false);
  const [uploadMessage, setUploadMessage] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null,
  );

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      if (!res.ok) return;
      const data = (await res.json()) as AuthStatus;
      setAuthStatus(data);
    } catch {
      setAuthError('Sunucu durumu alınamadı.');
    }
  }, []);

  const fetchAdminInfo = useCallback(async (activeToken: string) => {
    try {
      const res = await fetch('/api/admin/info', {
        headers: {Authorization: `Bearer ${activeToken}`},
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Oturum süresi doldu, lütfen yeniden giriş yapın.');
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as AdminServerInfo;
      setInfo(data);
      setWsUrl(data.wsUrl);
      setServerName(data.serverName);
      setMotd(data.motd);
    } catch {
      setSaveMessage({type: 'err', text: 'Sunucu bilgileri yüklenemedi.'});
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  useEffect(() => {
    if (token) {
      fetchAdminInfo(token);
    }
  }, [token, fetchAdminInfo]);

  // Poll admin info while background client provisioning is active
  useEffect(() => {
    if (!token || !info?.clientProvisioning) return;
    const timer = window.setInterval(() => {
      void fetchAdminInfo(token);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [token, info?.clientProvisioning, fetchAdminInfo]);

  const handleSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passwordInput.length < 6) {
      setAuthError('Yönetici şifresi en az 6 karakter olmalıdır.');
      return;
    }
    if (passwordInput !== confirmPasswordInput) {
      setAuthError('Girilen şifreler birbiriyle eşleşmiyor.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch'},
        body: JSON.stringify({password: passwordInput}),
      });
      const data = (await res.json()) as {token?: string; error?: string};
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? 'Kurulum tamamlanamadı.');
        return;
      }
      setPasswordInput('');
      setConfirmPasswordInput('');
      setAuthStatus({
        configured: true,
        envManaged: false,
        deviceLocked: true,
        authorizedDevice: true,
      });
      setToken(data.token);
    } catch {
      setAuthError('Bağlantı hatası oluştu.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!passwordInput) {
      setAuthError('Lütfen yönetici şifresini girin.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-Requested-With': 'fetch'},
        body: JSON.stringify({password: passwordInput}),
      });
      const data = (await res.json()) as {token?: string; error?: string};
      if (!res.ok || !data.token) {
        setAuthError(data.error ?? 'Giriş başarısız.');
        return;
      }
      setPasswordInput('');
      setAuthStatus((prev) =>
        prev ? {...prev, deviceLocked: true, authorizedDevice: true} : prev,
      );
      setToken(data.token);
    } catch {
      setAuthError('Bağlantı hatası oluştu.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSaveMessage(null);

    const trimmedUrl = wsUrl.trim();
    if (!trimmedUrl.startsWith('wss://') && !trimmedUrl.startsWith('ws://')) {
      setSaveMessage({type: 'err', text: 'WebSocket adresi wss:// veya ws:// ile başlamalıdır.'});
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          wsUrl: trimmedUrl,
          serverName: serverName.trim(),
          motd: motd.trim(),
        }),
      });
      const data = (await res.json()) as {
        wsUrl?: string;
        serverName?: string;
        motd?: string;
        updatedAt?: string;
        error?: string;
      };
      if (res.status === 401) {
        setToken(null);
        setAuthError('Oturum süresi doldu, lütfen yeniden giriş yapın.');
        return;
      }
      if (!res.ok) {
        setSaveMessage({type: 'err', text: data.error ?? 'Ayarlar kaydedilemedi.'});
        return;
      }
      setSaveMessage({type: 'ok', text: 'Sunucu ayarları başarıyla kaydedildi.'});
      await fetchAdminInfo(token);
    } catch {
      setSaveMessage({type: 'err', text: 'Ayarlar kaydedilirken bağlantı hatası oluştu.'});
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFile = (file: File | undefined) => {
    if (!file || !token || uploading) return;

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.zip') && !lower.endsWith('.html') && !lower.endsWith('.htm')) {
      setUploadMessage({
        type: 'err',
        text: 'Lütfen yalnızca Eaglercraft .zip veya .html dosyası seçin.',
      });
      return;
    }

    setUploadMessage(null);
    setUploading(true);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('clientFile', file);

    // Use XMLHttpRequest so large ~57 MB zip uploads display real progress percentages
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload-client');
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('X-Requested-With', 'fetch');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setUploadProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = async () => {
      setUploading(false);
      if (xhr.status === 401) {
        setToken(null);
        setAuthError('Oturum süresi doldu, lütfen yeniden giriş yapın.');
        return;
      }
      if (xhr.status === 413) {
        setUploadMessage({
          type: 'err',
          text: 'Dosya boyutu barındırma proxy sınırını (32 MB) aşıyor.',
        });
        return;
      }
      try {
        const parsed = JSON.parse(xhr.responseText) as {ok?: boolean; error?: string};
        if (xhr.status >= 200 && xhr.status < 300 && parsed.ok) {
          setUploadProgress(100);
          setShowReplaceUpload(false);
          setUploadMessage({
            type: 'ok',
            text: 'İstemci başarıyla yüklendi ve sisteme kalıcı olarak kaydedildi.',
          });
          await fetchAdminInfo(token);
        } else {
          setUploadMessage({type: 'err', text: parsed.error ?? 'Dosya yüklenemedi.'});
        }
      } catch {
        setUploadMessage({type: 'err', text: 'Sunucu yanıtı okunamadı.'});
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setUploadMessage({type: 'err', text: 'Yükleme sırasında ağ bağlantısı kesildi.'});
    };

    xhr.send(formData);
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleUploadFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    handleUploadFile(file);
  };

  const handleDownloadClient = async () => {
    if (!token || downloadingClient) return;
    setDownloadingClient(true);
    try {
      const res = await fetch('/api/admin/download-client', {
        headers: {Authorization: `Bearer ${token}`},
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Oturum süresi doldu, lütfen yeniden giriş yapın.');
        return;
      }
      if (!res.ok) {
        setUploadMessage({type: 'err', text: 'İstemci dosyası indirilemedi.'});
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'index.html';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setUploadMessage({type: 'err', text: 'Dosya indirilirken bağlantı hatası oluştu.'});
    } finally {
      setDownloadingClient(false);
    }
  };

  const handleAutoInstallClient = async (force = false) => {
    if (!token || startingAutoInstall) return;
    setStartingAutoInstall(true);
    setUploadMessage(null);
    try {
      const res = await fetch('/api/admin/auto-install-client', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({force}),
      });
      if (res.status === 401) {
        setToken(null);
        setAuthError('Oturum süresi doldu, lütfen yeniden giriş yapın.');
        return;
      }
      if (!res.ok) {
        setUploadMessage({type: 'err', text: 'Otomatik kurulum başlatılamadı.'});
        return;
      }
      setUploadMessage({
        type: 'ok',
        text: 'İstemci otomatik olarak indiriliyor ve Türkçe hazırlanıyor...',
      });
      await fetchAdminInfo(token);
    } catch {
      setUploadMessage({type: 'err', text: 'Otomatik kurulum başlatılırken bağlantı hatası oluştu.'});
    } finally {
      setStartingAutoInstall(false);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setInfo(null);
    setSaveMessage(null);
    setUploadMessage(null);
    setShowReplaceUpload(false);
  };

  const formatBytesMb = (bytes?: number) => {
    if (!bytes || bytes <= 0) return '';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100">
      {/* Top admin navigation bar */}
      <header className="border-b border-slate-800/80 bg-[#0A101B]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 text-sm">
            <Link
              to="/"
              className="font-display text-lg font-bold text-slate-50 hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              {info?.serverName ?? 'ZefirCraft'}
            </Link>
            <span aria-hidden="true" className="text-slate-600">
              /
            </span>
            <span className="text-slate-400 whitespace-nowrap shrink-0">Yönetim Paneli</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Siteye Dön</span>
            </Link>

            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/50 hover:text-rose-300 whitespace-nowrap shrink-0"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Çıkış Yap</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {!token ? (
          <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#0E1522] p-6 sm:p-8">
            {authStatus === null ? (
              <p className="text-sm text-slate-400">Yönetim durumu kontrol ediliyor...</p>
            ) : authStatus.deviceLocked && !authStatus.authorizedDevice ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-amber-400 shrink-0" aria-hidden="true" />
                  <h1 className="font-display text-xl font-bold text-slate-50">
                    Yetkisiz Cihaz
                  </h1>
                </div>
                <p className="text-sm leading-relaxed text-slate-400">
                  Bu yönetim paneli ilk kurulumu yapan yönetici cihazına kilitlenmiştir. Başka
                  cihazlardan erişilemez.
                </p>
                <Link
                  to="/"
                  className="inline-flex w-full items-center justify-center rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300"
                >
                  Ana Sayfaya Dön
                </Link>
              </div>
            ) : !authStatus.configured && !authStatus.envManaged ? (
              <form onSubmit={handleSetupSubmit} className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-sky-400 shrink-0" aria-hidden="true" />
                  <h1 className="font-display text-xl font-bold text-slate-50">
                    İlk Kurulum: Yönetici Şifresi
                  </h1>
                </div>
                <p className="text-sm leading-relaxed text-slate-400">
                  Şifre oluşturulduğunda bu cihaz yönetici cihazı olarak kaydedilir ve yönetim
                  paneli diğer cihazlara kapatılır.
                </p>

                <div>
                  <label
                    htmlFor="setup-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Yeni Şifre (en az 6 karakter)
                  </label>
                  <input
                    id="setup-password"
                    type="password"
                    autoComplete="new-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="setup-confirm"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Şifreyi Onayla
                  </label>
                  <input
                    id="setup-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPasswordInput}
                    onChange={(e) => setConfirmPasswordInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                    required
                  />
                </div>

                {authError && (
                  <p role="alert" className="text-xs font-medium text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-60"
                >
                  {authSubmitting ? 'Kaydediliyor...' : 'Şifreyi Oluştur ve Giriş Yap'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleLoginSubmit} className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-5 w-5 text-sky-400 shrink-0" aria-hidden="true" />
                  <h1 className="font-display text-xl font-bold text-slate-50">Yönetici Girişi</h1>
                </div>
                <p className="text-sm text-slate-400">
                  Sunucu WebSocket adresini düzenlemek ve sistem bilgilerini görmek için şifreyi
                  girin.
                </p>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Yönetici Şifresi
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                    required
                  />
                </div>

                {authError && (
                  <p role="alert" className="text-xs font-medium text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-60"
                >
                  {authSubmitting ? 'Doğrulanıyor...' : 'Giriş Yap'}
                </button>
              </form>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Summary metrics strip */}
            <section className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-[#0E1522] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Aktif Tarayıcı Oyuncusu</span>
                  <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
                </div>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-50">
                  {info?.activePlayers ?? 0}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0E1522] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>WebSocket Adresi</span>
                  <Server className="h-4 w-4 text-sky-400" aria-hidden="true" />
                </div>
                <p className="mt-2 truncate font-mono text-sm font-medium text-sky-300">
                  {info?.wsUrl ?? wsUrl}
                </p>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0E1522] p-5">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>İstemci Durumu (/client/)</span>
                  <Play className="h-4 w-4 text-sky-400" aria-hidden="true" />
                </div>
                <p className="mt-2 text-sm font-semibold text-slate-100">
                  {info?.clientReady
                    ? 'Yüklü ve Hazır'
                    : info?.clientProvisioning
                      ? 'Otomatik İndiriliyor...'
                      : 'Dosya Bekleniyor'}
                </p>
              </div>
            </section>

            {/* Main configuration + diagnostics grid */}
            <div className="grid gap-8 lg:grid-cols-12">
              <section className="rounded-2xl border border-slate-800 bg-[#0E1522] p-6 lg:col-span-7">
                <h1 className="font-display text-xl font-bold text-slate-50">Sunucu Ayarları</h1>
                <p className="mt-1 text-sm text-slate-400">
                  Buradaki ayarlar doğrudan <code className="font-mono text-slate-300">/play</code>{' '}
                  istemcisine ve ana sayfaya yansır.
                </p>

                <form onSubmit={handleSaveSettings} className="mt-6 space-y-5">
                  <div>
                    <label htmlFor="ws-url" className="block text-xs font-medium text-slate-300">
                      WebSocket Sunucu Adresi
                    </label>
                    <input
                      id="ws-url"
                      type="text"
                      value={wsUrl}
                      onChange={(e) => setWsUrl(e.target.value)}
                      placeholder="wss://ws.example.com"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 font-mono text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                      required
                    />
                    <p className="mt-1.5 text-xs text-slate-500">
                      Örnek: <code className="font-mono">wss://oyna.sunucun.com</code> (HTTPS
                      sitelerde güvenlik için <code className="font-mono">wss://</code> önerilir)
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="server-name"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Sunucu Adı
                    </label>
                    <input
                      id="server-name"
                      type="text"
                      value={serverName}
                      onChange={(e) => setServerName(e.target.value)}
                      maxLength={40}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                      required
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="server-motd"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Ana Sayfa Üst Başlık / Duyuru
                    </label>
                    <input
                      id="server-motd"
                      type="text"
                      value={motd}
                      onChange={(e) => setMotd(e.target.value)}
                      maxLength={120}
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#070B12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400"
                    />
                  </div>

                  {saveMessage && (
                    <p
                      role="status"
                      className={`text-sm font-medium ${
                        saveMessage.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {saveMessage.text}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-5">
                    <span className="font-mono text-xs tabular-nums text-slate-500">
                      {info?.updatedAt
                        ? `Son güncelleme: ${new Date(info.updatedAt).toLocaleString('tr-TR')}`
                        : ''}
                    </span>

                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-lg bg-sky-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-60"
                    >
                      <Save className="h-4 w-4" aria-hidden="true" />
                      <span>{saving ? 'Kaydediliyor...' : 'Değişiklikleri Kaydet'}</span>
                    </button>
                  </div>
                </form>
              </section>

              <aside className="space-y-6 lg:col-span-5">
                {/* Client ZIP/HTML upload card: visible only to authenticated admin; auto-hides once ready or auto-installing */}
                {info && ((!info.clientReady && !info.clientProvisioning) || showReplaceUpload) && (
                  <section className="rounded-2xl border border-slate-800 bg-[#0E1522] p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h2 className="font-display text-lg font-bold text-slate-50">
                          İstemci Paketi Yükle (.zip / .html)
                        </h2>
                        <p className="mt-1 text-sm text-slate-400">
                          İndirdiğin <code className="font-mono text-sky-300">26.2 zeus .zip</code>{' '}
                          arşivini doğrudan buraya yükle; otomatik açılır ve kalıcı olarak kaydedilir.
                        </p>
                      </div>
                      {info?.clientReady && (
                        <button
                          type="button"
                          onClick={() => setShowReplaceUpload(false)}
                          className="text-xs text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
                        >
                          Vazgeç
                        </button>
                      )}
                    </div>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={handleDrop}
                      className={`mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
                        dragging
                          ? 'border-sky-400 bg-sky-400/10'
                          : 'border-slate-700 bg-[#070B12] hover:border-slate-600'
                      }`}
                    >
                      <FileArchive className="h-8 w-8 text-sky-400" aria-hidden="true" />
                      <p className="mt-3 text-sm font-medium text-slate-200">
                        Dosyayı buraya sürükle veya seç
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Desteklenen: .zip (en fazla 150 MB) veya tek .html
                      </p>

                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".zip,.html,.htm"
                        onChange={handleFileInputChange}
                        disabled={uploading}
                        className="sr-only"
                        id="client-zip-input"
                      />
                      <label
                        htmlFor="client-zip-input"
                        className={`mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-300 ${
                          uploading ? 'pointer-events-none opacity-60' : ''
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{uploading ? 'Yükleniyor...' : 'ZIP veya HTML Seç'}</span>
                      </label>

                      {uploading && (
                        <div className="mt-4 w-full space-y-1.5">
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className="h-full bg-sky-400 transition-all duration-150"
                              style={{width: `${uploadProgress}%`}}
                            />
                          </div>
                          <p className="font-mono text-xs tabular-nums text-sky-300">
                            {uploadProgress < 99
                              ? `Yükleniyor: %${uploadProgress}`
                              : 'ZIP arşivi açılıyor ve kuruluyor...'}
                          </p>
                        </div>
                      )}
                    </div>

                    {uploadMessage && (
                      <p
                        role="status"
                        className={`mt-3 text-xs font-medium ${
                          uploadMessage.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {uploadMessage.text}
                      </p>
                    )}
                  </section>
                )}

                <section className="rounded-2xl border border-slate-800 bg-[#0E1522] p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-slate-50">
                        İstemci Dosya Durumu
                      </h2>
                      <p className="mt-1 text-sm text-slate-400">
                        <code className="font-mono text-slate-300">/client/</code> dizini durumu
                      </p>
                    </div>
                    {info?.clientReady && !showReplaceUpload && (
                      <button
                        type="button"
                        onClick={() => {
                          setUploadMessage(null);
                          setShowReplaceUpload(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#070B12] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:border-sky-400/60 hover:text-sky-300 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>İstemciyi Değiştir</span>
                      </button>
                    )}
                  </div>

                  {uploadMessage && !showReplaceUpload && (
                    <p
                      role="status"
                      className={`mt-3 text-xs font-medium ${
                        uploadMessage.type === 'ok' ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {uploadMessage.text}
                    </p>
                  )}

                  <ul className="mt-5 divide-y divide-slate-800/80 border-y border-slate-800/80 text-sm">
                    <li className="flex items-center justify-between py-3">
                      <span className="font-mono text-slate-200">
                        index.html{' '}
                        {info?.clientFiles.indexSizeBytes ? (
                          <span className="text-xs text-slate-500 tabular-nums">
                            ({formatBytesMb(info.clientFiles.indexSizeBytes)})
                          </span>
                        ) : null}
                      </span>
                      {info?.clientFiles.indexHtml ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          <span>Mevcut</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          <span>Eksik</span>
                        </span>
                      )}
                    </li>
                    {[
                      {name: 'classes.js', ok: info?.clientFiles.classesJs},
                      {name: 'assets.epk', ok: info?.clientFiles.assetsEpk},
                      {name: 'workers/', ok: info?.clientFiles.workers},
                    ].map((file) => (
                      <li key={file.name} className="flex items-center justify-between py-3">
                        <span className="font-mono text-slate-200">{file.name}</span>
                        {file.ok ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            <span>Mevcut</span>
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {info?.clientReady ? 'Tek dosya modunda gerekmez' : 'İsteğe bağlı'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6 flex flex-col gap-3">
                    {info?.clientProvisioning && (
                      <div className="flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3.5 py-2.5 text-xs text-sky-200">
                        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
                        <span>İstemci otomatik olarak indiriliyor ve Türkçe yamalanıyor...</span>
                      </div>
                    )}

                    {!info?.clientReady && info?.clientError && (
                      <p className="text-xs text-amber-300">{info.clientError}</p>
                    )}

                    {!info?.clientReady && !info?.clientProvisioning && (
                      <button
                        type="button"
                        onClick={() => handleAutoInstallClient(false)}
                        disabled={startingAutoInstall}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-300 disabled:opacity-60"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {startingAutoInstall ? 'Başlatılıyor...' : 'Otomatik İndir ve Kur'}
                        </span>
                      </button>
                    )}

                    <Link
                      to="/play"
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-[#070B12] px-4 py-2.5 text-sm font-semibold text-slate-100 transition-colors hover:border-sky-400/60 hover:text-sky-300"
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>İstemciyi Test Et (/play)</span>
                    </Link>

                    {info?.clientReady && (
                      <button
                        type="button"
                        onClick={handleDownloadClient}
                        disabled={downloadingClient}
                        className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-[#070B12] px-4 py-2 text-xs font-medium text-slate-300 transition-colors hover:border-sky-400/60 hover:text-sky-300 disabled:opacity-60"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {downloadingClient
                            ? 'İndiriliyor...'
                            : 'Yamalı HTML İndir (GitHub client/ için)'}
                        </span>
                      </button>
                    )}
                  </div>
                </section>
              </aside>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
