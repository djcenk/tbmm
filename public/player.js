(function () {
  var STREAM_URL = "https://tv-trthaber8.medya.trt.com.tr/master.m3u8";
  var audio = document.getElementById("audio");
  var playBtn = document.getElementById("playBtn");
  var muteBtn = document.getElementById("muteBtn");
  var volume = document.getElementById("volume");
  var statusPill = document.getElementById("statusPill");
  var statusText = document.getElementById("statusText");
  var stageLabel = document.getElementById("stageLabel");
  var copyBtn = document.getElementById("copyBtn");
  var hls = null;
  var wantPlay = false;

  function setStatus(state, text) {
    statusPill.setAttribute("data-state", state);
    statusText.textContent = text;
  }

  function setPlayingUi(playing) {
    playBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    playBtn.setAttribute("aria-label", playing ? "Yayını duraklat" : "Yayını başlat");
    stageLabel.textContent = playing ? "Canlı yayın çalıyor" : "Yayını başlatmak için dokunun";
  }

  function destroyHls() {
    if (hls) {
      hls.destroy();
      hls = null;
    }
  }

  function attachStream() {
    destroyHls();
    if (window.Hls && Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        liveSyncDurationCount: 3,
        liveDurationInfinity: true,
      });
      hls.loadSource(STREAM_URL);
      hls.attachMedia(audio);
      hls.on(Hls.Events.MANIFEST_PARSED, function () {
        if (wantPlay) {
          audio.play().catch(function () {
            setStatus("waiting", "Oynatmak için tekrar dokunun");
          });
        }
      });
      hls.on(Hls.Events.ERROR, function (_event, data) {
        if (!data || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          setStatus("waiting", "Yayın bekleniyor");
          hls.startLoad();
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
          return;
        }
        setStatus("error", "Yayın alınamadı");
        setPlayingUi(false);
      });
      return;
    }

    if (audio.canPlayType("application/vnd.apple.mpegurl")) {
      audio.src = STREAM_URL;
      if (wantPlay) {
        audio.play().catch(function () {
          setStatus("waiting", "Oynatmak için tekrar dokunun");
        });
      }
      return;
    }

    setStatus("error", "Bu tarayıcı HLS çalamıyor");
  }

  function probePlaylist() {
    return fetch(STREAM_URL, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("playlist");
        return res.text();
      })
      .then(function (text) {
        if (text.indexOf("#EXTM3U") === -1) throw new Error("playlist");
        return fetch("https://tv-trthaber8.medya.trt.com.tr/master_128.m3u8", { cache: "no-store" })
          .then(function (res) { return res.ok ? res.text() : ""; })
          .then(function (media) {
            var ended = media.indexOf("#EXT-X-ENDLIST") !== -1;
            if (!wantPlay) {
              setStatus(ended ? "waiting" : "live", ended ? "Yayın henüz canlı değil" : "Kaynak hazır");
            }
            return true;
          });
      })
      .catch(function () {
        if (!wantPlay) setStatus("waiting", "Yayın bekleniyor");
        return false;
      });
  }

  playBtn.addEventListener("click", function () {
    if (!audio.paused && wantPlay) {
      wantPlay = false;
      audio.pause();
      setPlayingUi(false);
      probePlaylist();
      return;
    }
    wantPlay = true;
    setStatus("waiting", "Bağlanıyor");
    attachStream();
    audio.play().catch(function () {});
  });

  muteBtn.addEventListener("click", function () {
    audio.muted = !audio.muted;
    muteBtn.textContent = audio.muted ? "Sesi aç" : "Sesi kapat";
  });

  volume.addEventListener("input", function () {
    audio.volume = Number(volume.value);
    if (audio.volume > 0) {
      audio.muted = false;
      muteBtn.textContent = "Sesi kapat";
    }
  });

  audio.addEventListener("playing", function () {
    setPlayingUi(true);
    setStatus("playing", "Canlı yayında");
  });
  audio.addEventListener("ended", function () {
    wantPlay = false;
    setPlayingUi(false);
    setStatus("waiting", "Yayın henüz canlı değil");
    stageLabel.textContent = "Yayını başlatmak için dokunun";
  });
  audio.addEventListener("pause", function () {
    if (!wantPlay) setPlayingUi(false);
  });
  audio.addEventListener("waiting", function () {
    if (wantPlay) setStatus("waiting", "Tamponlanıyor");
  });
  audio.addEventListener("error", function () {
    if (wantPlay) setStatus("error", "Yayın alınamadı");
  });

  copyBtn.addEventListener("click", function () {
    var url = STREAM_URL;
    function done() {
      copyBtn.textContent = "Kopyalandı";
      setTimeout(function () { copyBtn.textContent = "Adresi kopyala"; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done).catch(function () {
        window.prompt("Yayın adresi", url);
      });
    } else {
      window.prompt("Yayın adresi", url);
    }
  });

  probePlaylist();
  setInterval(probePlaylist, 15000);

  var visitorEl = document.getElementById("visitorCount");
  var presenceUrl = location.pathname.indexOf("/tbmm") === 0 ? "/tbmm/api/presence" : "/api/presence";
  var visitorId = "";
  try {
    visitorId = sessionStorage.getItem("tbmmVisitorId") || "";
  } catch (_err) {}
  if (!visitorId) {
    visitorId = "v" + Math.random().toString(36).slice(2) + Date.now().toString(36);
    try { sessionStorage.setItem("tbmmVisitorId", visitorId); } catch (_err) {}
  }

  function renderVisitors(count) {
    if (!visitorEl) return;
    if (typeof count !== "number" || !isFinite(count) || count < 0) {
      visitorEl.textContent = "Şu an bu sayfada: — kişi";
      return;
    }
    visitorEl.textContent = "Şu an bu sayfada: " + count + " kişi";
  }

  function heartbeat(leave) {
    var payload = JSON.stringify({ id: visitorId, leave: !!leave });
    if (leave && navigator.sendBeacon) {
      navigator.sendBeacon(presenceUrl, new Blob([payload], { type: "application/json" }));
      return;
    }
    fetch(presenceUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      cache: "no-store",
      keepalive: !!leave,
    })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(); })
      .then(function (data) { renderVisitors(data.count); })
      .catch(function () {
        if (!leave) renderVisitors(null);
      });
  }

  heartbeat(false);
  setInterval(function () { heartbeat(false); }, 8000);
  window.addEventListener("pagehide", function () { heartbeat(true); });
})();
