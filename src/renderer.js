// renderer.js
// Motor gráfico compartido entre la ventana de control y la de proyección.

(function () {

  // ─── roundRect polyfill ───────────────────────────────────────────────────
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      if (w < 2 * r) r = w / 2;
      if (h < 2 * r) r = h / 2;
      this.beginPath();
      this.moveTo(x + r, y);
      this.lineTo(x + w - r, y);
      this.quadraticCurveTo(x + w, y, x + w, y + r);
      this.lineTo(x + w, y + h - r);
      this.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      this.lineTo(x + r, y + h);
      this.quadraticCurveTo(x, y + h, x, y + h - r);
      this.lineTo(x, y + r);
      this.quadraticCurveTo(x, y, x + r, y);
      this.closePath();
      return this;
    };
  }

  // ─── Dimensiones lógicas ──────────────────────────────────────────────────
  function getCanvasLogicalSize(canvas) {
    if (!canvas) return { w: 0, h: 0 };
    const dpr = Math.min(window.devicePixelRatio, 2);
    if (canvas.dataset.logicalWidth && canvas.dataset.logicalHeight) {
      return {
        w: parseFloat(canvas.dataset.logicalWidth),
        h: parseFloat(canvas.dataset.logicalHeight)
      };
    }
    return { w: canvas.width / dpr, h: canvas.height / dpr };
  }

  // ─── Word wrap ────────────────────────────────────────────────────────────
  function wrapTextToLines(ctx, text, maxWidth, fontSize, fontFamily) {
    ctx.font = `bold ${fontSize}px ${fontFamily}`;
    const paragraphs = text.split('\n');
    const lines = [];
    for (const paragraph of paragraphs) {
      if (!paragraph) { lines.push(''); continue; }
      const words = paragraph.split(' ');
      let currentLine = words[0] || '';
      for (let i = 1; i < words.length; i++) {
        const testLine = currentLine + ' ' + words[i];
        if (ctx.measureText(testLine).width > maxWidth) {
          lines.push(currentLine);
          currentLine = words[i];
        } else {
          currentLine = testLine;
        }
      }
      lines.push(currentLine);
    }
    return lines;
  }

  // ─── Fondos animados ──────────────────────────────────────────────────────
  function drawAnimBg(ctx, w, h, time, key) {
    if (key === 'aurora') {
      const grd = ctx.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#0a0a1a');
      grd.addColorStop(0.3 + Math.sin(time * 0.2) * 0.1, '#1a0a3e');
      grd.addColorStop(0.6 + Math.cos(time * 0.15) * 0.1, '#0f2a4a');
      grd.addColorStop(1, '#0a0a1a');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(0, h * 0.3 + i * 50);
        for (let x = 0; x < w; x += 8)
          ctx.lineTo(x, h * 0.3 + i * 50 + Math.sin(x * 0.008 + time + i * 1.3) * 40);
        ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
        ctx.fillStyle = `rgba(100,70,200,${0.08 + Math.sin(time * 0.3 + i) * 0.04})`; ctx.fill();
      }
    } else if (key === 'water') {
      ctx.fillStyle = '#001525'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 10; i++) {
        const y = h * 0.2 + i * h * 0.08;
        const shimmer = Math.sin(time * 0.8 + i * 0.6) * 0.5 + 0.5;
        ctx.strokeStyle = `rgba(80,160,255,${0.08 * shimmer})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, y);
        for (let x = 0; x < w; x += 15)
          ctx.lineTo(x, y + Math.sin(x * 0.015 + time + i * 0.5) * 8);
        ctx.stroke();
      }
      const wg = ctx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,h*.6);
      wg.addColorStop(0,'rgba(0,80,160,0.15)'); wg.addColorStop(1,'transparent');
      ctx.fillStyle = wg; ctx.fillRect(0,0,w,h);
    } else if (key === 'galaxy') {
      ctx.fillStyle = '#050510'; ctx.fillRect(0,0,w,h);
      for (let i = 0; i < 60; i++) {
        const sx=(Math.sin(i*137.5)*.5+.5)*w, sy=(Math.cos(i*73.3)*.5+.5)*h;
        const twinkle=Math.sin(time*1.5+i)*.5+.5;
        ctx.fillStyle=`rgba(255,255,255,${0.2*twinkle})`; ctx.fillRect(sx,sy,1.5,1.5);
      }
      const mg=ctx.createRadialGradient(w*.3,h*.4,0,w*.3,h*.4,w*.5);
      mg.addColorStop(0,'rgba(100,50,200,0.15)'); mg.addColorStop(.5,'rgba(50,20,150,0.08)'); mg.addColorStop(1,'transparent');
      ctx.fillStyle=mg; ctx.fillRect(0,0,w,h);
    } else {
      ctx.fillStyle = '#0a0a1a'; ctx.fillRect(0,0,w,h);
    }
  }

  function addVignette(ctx, w, h) {
    const vg = ctx.createRadialGradient(w/2,h/2,h*.3,w/2,h/2,h*.85);
    vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(0,0,0,0.45)');
    ctx.fillStyle=vg; ctx.fillRect(0,0,w,h);
  }

  // ─── Fondo principal ──────────────────────────────────────────────────────
  function drawBackground(ctx, w, h, time, bgConfig, videoElement, imageElement, imageLoaded) {
    if (!bgConfig) { ctx.fillStyle='#000'; ctx.fillRect(0,0,w,h); return; }
    const type = bgConfig.type || 'anim';
    if (type === 'solid') {
      ctx.fillStyle = bgConfig.color || '#0a0a1a'; ctx.fillRect(0,0,w,h);
    } else if (type === 'video') {
      if (videoElement && videoElement.readyState >= 2 && videoElement.videoWidth) {
        const vw = videoElement.videoWidth, vh = videoElement.videoHeight;
        const scale = Math.max(w/vw, h/vh), dw = vw*scale, dh = vh*scale;
        ctx.drawImage(videoElement, (w-dw)/2, (h-dh)/2, dw, dh);
      } else {
        ctx.fillStyle = '#000000'; ctx.fillRect(0,0,w,h);
      }
    } else if (type === 'image' && imageElement && imageLoaded) {
      const scale = Math.max(w/imageElement.naturalWidth, h/imageElement.naturalHeight);
      const dw = imageElement.naturalWidth*scale, dh = imageElement.naturalHeight*scale;
      ctx.drawImage(imageElement, (w-dw)/2, (h-dh)/2, dw, dh);
    } else {
      drawAnimBg(ctx, w, h, time, bgConfig.key || 'aurora');
    }
    addVignette(ctx, w, h);
  }

  // ─── Texto ────────────────────────────────────────────────────────────────
  function drawText(ctx, text, w, h, settings, refText, textOpacity, offsetY, textScale, blurAmount, bibleVersion) {
    if (!text) return;
    const s = settings;
    const opacity = (textOpacity !== undefined) ? textOpacity : 1;
    if (opacity <= 0) return;

    ctx.save();
    ctx.globalAlpha = opacity;
    if (blurAmount > 0) {
      ctx.filter = `blur(${blurAmount * 8}px)`;
    } else {
      ctx.filter = 'none';
    }
    ctx.shadowColor='transparent'; ctx.shadowBlur=0; ctx.shadowOffsetX=0; ctx.shadowOffsetY=0;

    const REFERENCE_HEIGHT = 720;
    const scale = (h / REFERENCE_HEIGHT) * (textScale || 1);

    const marginX  = w * 0.08;
    const marginY  = h * 0.08;
    const maxWidth  = w - marginX * 2;
    const maxHeight = h - marginY * 2;

    let fontSize = s.fontSize * scale;
    let lines = [], lineH = 0, totalH = 0;
    const minFont = 14 * scale;

    for (let attempt = 0; attempt < 30; attempt++) {
      lineH = fontSize * s.lineHeight;
      lines = wrapTextToLines(ctx, text, maxWidth, fontSize, s.fontFamily);
      totalH = lines.length * lineH;
      if (totalH <= maxHeight || fontSize <= minFont) break;
      fontSize -= 2 * scale;
    }

    ctx.font = `bold ${fontSize}px ${s.fontFamily}`;
    ctx.textBaseline = 'middle';

    let startY;
    if (s.valign === 'top')         startY = marginY + lineH/2;
    else if (s.valign === 'bottom') startY = h - marginY - totalH + lineH/2;
    else                            startY = (h - totalH)/2 + lineH/2;
    startY += (offsetY || 0) * h;

    ctx.textAlign = s.align==='left' ? 'left' : s.align==='right' ? 'right' : 'center';

    if (s.shadow) {
      ctx.shadowColor   = `rgba(0,0,0,${s.shadowOpacity||0.95})`;
      ctx.shadowBlur    = 20 * scale;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 5 * scale;
    }

    lines.forEach((line, i) => {
      const x = s.align==='left' ? marginX : s.align==='right' ? w-marginX : w/2;
      ctx.fillStyle = s.textColor;
      ctx.fillText(line, x, startY + i*lineH);
    });

    ctx.shadowColor='transparent'; ctx.shadowBlur=0; ctx.shadowOffsetX=0; ctx.shadowOffsetY=0;

    if (refText) {
      const refFontSize = Math.max(16*scale, Math.min(28*scale, fontSize*0.45));
      const refMargin   = 24 * scale;
      ctx.font=`700 ${refFontSize}px ${s.fontFamily}`;
      ctx.textAlign='right'; ctx.textBaseline='bottom';
      ctx.shadowColor='rgba(0,0,0,0.9)'; ctx.shadowBlur=12*scale;
      ctx.shadowOffsetX=0; ctx.shadowOffsetY=3*scale;
      ctx.fillStyle='rgba(255,255,255,0.85)';

      // Si hay versión de biblia, mostrarla junto a la referencia
      let displayRef = refText;
      if (bibleVersion) {
        displayRef = refText + '  ·  ' + bibleVersion;
      }
      ctx.fillText(displayRef, w-refMargin, h-refMargin);
      ctx.shadowColor='transparent'; ctx.shadowBlur=0; ctx.shadowOffsetY=0;
    }

    ctx.filter = 'none';
    ctx.restore();
  }

  // ─── Media del setlist ────────────────────────────────────────────────────
  function drawSetlistMedia(ctx, w, h, mediaState, mediaElements) {
    if (!mediaState) return;
    ctx.fillStyle='#000'; ctx.fillRect(0,0,w,h);
    if (mediaState.type === 'image') {
      const img = mediaElements.setlistImage;
      if (img && img.complete && img.naturalWidth) {
        const zoom = mediaState.zoom || 1;
        // ─── OFFSETS NORMALIZADOS (-1 a 1) ──────────────────────────────
        // Los offsets se normalizan en control.html antes de enviarse.
        // offsetNormX/Y están en el rango [-1, 1] relativo al tamaño
        // base de la imagen (cover-fit). Esto garantiza sincronización
        // perfecta entre previsualización y proyección con diferentes
        // resoluciones.
        const offsetNormX = mediaState.offsetNormX !== undefined ? mediaState.offsetNormX : 0;
        const offsetNormY = mediaState.offsetNormY !== undefined ? mediaState.offsetNormY : 0;
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const canvasAspect = w / h;
        let baseW, baseH;
        if (imgAspect > canvasAspect) { baseW = w; baseH = w / imgAspect; }
        else                          { baseH = h; baseW = h * imgAspect; }
        const drawW = baseW * zoom;
        const drawH = baseH * zoom;
        // Convertir offsets normalizados a pixels locales
        const offsetX = offsetNormX * baseW;
        const offsetY = offsetNormY * baseH;
        const drawX = w / 2 + offsetX - drawW / 2;
        const drawY = h / 2 + offsetY - drawH / 2;
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
      } else {
        ctx.fillStyle='#6b6b80'; ctx.font='bold 16px Segoe UI';
        ctx.textAlign='center'; ctx.textBaseline='middle';
        ctx.fillText('Cargando imagen...', w/2, h/2);
      }
    } else if (mediaState.type === 'video') {
      const video = mediaElements.setlistVideo;
      if (video && video.readyState >= 2 && video.videoWidth) {
        const vw = video.videoWidth, vh = video.videoHeight;
        const vidAspect = vw / vh, canvasAspect = w / h;
        let drawW, drawH, drawX, drawY;
        if (vidAspect > canvasAspect) { 
          drawW = w; drawH = w / vidAspect; drawX = 0; drawY = (h - drawH) / 2; 
        } else { 
          drawH = h; drawW = h * vidAspect; drawY = 0; drawX = (w - drawW) / 2; 
        }
        ctx.drawImage(video, drawX, drawY, drawW, drawH);
      } else {
        const time = performance.now() / 1000;
        ctx.fillStyle='#1a1a2e'; ctx.fillRect(0,0,w,h);
        ctx.fillStyle='#6366f1'; 
        ctx.font='bold 14px Segoe UI';
        ctx.textAlign='center'; ctx.textBaseline='middle';
        const dots = '.'.repeat(Math.floor(time * 2) % 4);
        ctx.fillText(`Cargando video${dots}`, w/2, h/2);
        ctx.strokeStyle='#6366f1';
        ctx.lineWidth=3;
        ctx.beginPath();
        ctx.arc(w/2, h/2 + 30, 20, 0, Math.PI * 2 * ((time * 0.5) % 1));
        ctx.stroke();
      }
    }
    addVignette(ctx,w,h);
  }

  // ─── Render de un frame ───────────────────────────────────────────────────
  function renderProjection(ctx, canvas, proj, time, mediaElements, textOpacity, textOffsetY, textScale, textBlur) {
    const { w, h } = getCanvasLogicalSize(canvas);
    ctx.clearRect(0, 0, w, h);

    if (proj.isBlack) {
      ctx.fillStyle='#000'; ctx.fillRect(0,0,w,h); return;
    }
    if (proj.isLogo) {
      const bgConfig = proj.logoBg ? proj.logoBg : proj.bg;
      drawBackground(ctx, w, h, time, bgConfig, mediaElements.mainVideo, mediaElements.mainImage, mediaElements.mainImageLoaded);
      return;
    }
    if (proj.setlistMedia) {
      drawSetlistMedia(ctx, w, h, proj.setlistMedia, mediaElements); return;
    }

    drawBackground(ctx, w, h, time, proj.bg, mediaElements.mainVideo, mediaElements.mainImage, mediaElements.mainImageLoaded);

    if (proj.text && !proj.hideLyrics) {
      drawText(ctx, proj.text, w, h, proj.settings, proj.ref||undefined, textOpacity, textOffsetY, textScale, textBlur, proj.bibleVersion);
    }
  }

  // ─── Media Manager ────────────────────────────────────────────────────────
  function createMediaManager(opts) {
    opts = opts || {};
    const images = new Map();
    const videos = new Map();
    let setlistImg = null;
    let setlistVid = null;
    let onSetlistImageReady = null;
    let onSetlistVideoReady = null;

    const audioOwner = opts.audioOwner || null;
    const hasAudio = audioOwner === 'control';

    function setOnSetlistImageReady(fn) { onSetlistImageReady = fn; }
    function setOnSetlistVideoReady(fn) { onSetlistVideoReady = fn; }

    let videoContainer = document.getElementById('lumen-video-container');
    if (!videoContainer) {
      videoContainer = document.createElement('div');
      videoContainer.id = 'lumen-video-container';
      videoContainer.style.cssText = 'position:fixed;bottom:0;right:0;width:10px;height:10px;opacity:0.01;overflow:hidden;pointer-events:none;z-index:-1;';
      document.body.appendChild(videoContainer);
    }

    function getImage(filePath, onReady) {
      if (!filePath) return null;
      const key = filePath.replace(/\\/g, '/');
      if (images.has(key)) {
        const entry = images.get(key);
        if (onReady) {
          if (entry.loaded) setTimeout(onReady, 0);
          else { entry.callbacks = entry.callbacks || []; entry.callbacks.push(onReady); }
        }
        return entry;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const entry = { img, loaded: false, version: 1, callbacks: onReady ? [onReady] : [] };
      img.onload = () => {
        entry.loaded = true;
        const cbs = entry.callbacks || [];
        entry.callbacks = [];
        cbs.forEach(cb => { try { cb(); } catch(e) {} });
      };
      img.onerror = () => { entry.loaded = false; entry.callbacks = []; };
      img.src = `file://${filePath.replace(/\\/g, '/')}`;
      images.set(key, entry);
      return entry;
    }

    function getVideo(filePath, videoOpts) {
      if (!filePath) return null;
      videoOpts = videoOpts || {};
      const key = filePath.replace(/\\/g, '/');
      const normalizedPath = filePath.replace(/\\/g, '/');
      const fileUrl = `file://${normalizedPath}`;

      if (videos.has(key)) {
        const entry = videos.get(key);
        const shouldMute = !hasAudio || (videoOpts.muted === true);
        if (entry.el.muted !== shouldMute) entry.el.muted = shouldMute;
        if (shouldMute) entry.el.volume = 0;
        else if (entry.el.volume !== 1.0) entry.el.volume = 1.0;
        const shouldLoop = videoOpts.loop !== false;
        if (entry.el.loop !== shouldLoop) entry.el.loop = shouldLoop;
        if (entry.el.paused && videoOpts.autoPlay !== false) {
          entry.el.play().catch(()=>{});
        }
        return entry.el;
      }

      const el = document.createElement('video');
      // ─── LOOP NATIVO PARA REPRODUCCIÓN SIN GAP ─────────────────────────
      // El atributo loop nativo del browser está optimizado para minimizar
      // el tiempo entre iteraciones. A diferencia del seek manual con
      // timeupdate (que causa re-buffering y gap de ~1s), el loop nativo
      // mantiene el video decodificado en memoria y reinicia sin pausa.
      const shouldLoop = videoOpts.loop !== false;
      el.loop = shouldLoop;
      const shouldMute = !hasAudio || (videoOpts.muted === true);
      el.muted = shouldMute;
      el.volume = shouldMute ? 0 : 1.0;
      el.playsInline = true;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.style.cssText = 'width:2px;height:2px;position:absolute;opacity:0.01;pointer-events:none;';
      el.src = fileUrl;
      el.load();

      const entry = { el, playing: false, ready: false };

      // Los videos con loop=true confían en el loop nativo del navegador.
      // No se añaden handlers de 'ended' ni 'timeupdate' para evitar
      // interferencias que causen parpadeo (gap negro) al reiniciar el loop.

      el.addEventListener('canplay', function onCanPlay() {
        el.removeEventListener('canplay', onCanPlay);
        entry.ready = true;
      }, { once: true });

      videoContainer.appendChild(el);
      videos.set(key, entry);

      if (videoOpts.autoPlay !== false) {
        el.play().then(() => { entry.playing = true; }).catch(()=>{});
      }

      return el;
    }

    function preloadVideo(filePath, videoOpts) {
      videoOpts = videoOpts || {};
      if (!filePath) return;
      const normalizedPath = filePath.replace(/\\/g, '/');
      const key = normalizedPath;
      if (videos.has(key)) return;
      const fileUrl = `file://${normalizedPath}`;
      const el = document.createElement('video');
      const shouldLoop = videoOpts.loop === true;
      el.loop = shouldLoop;
      el.muted = true;
      el.volume = 0;
      el.playsInline = true;
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.style.cssText = 'width:2px;height:2px;position:absolute;opacity:0.01;pointer-events:none;';
      el.src = fileUrl;
      el.load();
      el.play().then(() => {
        setTimeout(() => { el.pause(); }, 100);
      }).catch(()=>{});
      videoContainer.appendChild(el);
      videos.set(key, { el, playing: false, ready: false, preloaded: true });

      el.addEventListener('canplay', function onCanPlay() {
        el.removeEventListener('canplay', onCanPlay);
        const entry = videos.get(key);
        if (entry) entry.ready = true;
      }, { once: true });
    }

    function stopAllVideos() {
      videos.forEach(v => {
        if (v._loopHandler) v.el.removeEventListener('timeupdate', v._loopHandler);
        v.el.pause(); v.el.src = ''; if(v.el.parentNode) v.el.parentNode.removeChild(v.el); v.playing = false;
      });
      videos.clear();
    }

    function stopVideo(filePath) {
      if (!filePath) return;
      const key = filePath.replace(/\\/g, '/');
      const entry = videos.get(key);
      if (entry) {
        if (entry._loopHandler) entry.el.removeEventListener('timeupdate', entry._loopHandler);
        if (entry._endedHandler) entry.el.removeEventListener('ended', entry._endedHandler);
        entry.el.pause();
        entry.el.src = '';
        if(entry.el.parentNode) entry.el.parentNode.removeChild(entry.el);
        entry.el.load();
        videos.delete(key);
      }
    }

    function isVideoReady(filePath) {
      if (!filePath) return false;
      const key = filePath.replace(/\\/g, '/');
      const entry = videos.get(key);
      if (!entry) return false;
      return entry.ready && entry.el.readyState >= 2 && entry.el.videoWidth > 0;
    }

    function getMediaForProjection(proj, preservePaths, skipCleanup) {
      const p = proj || {};
      let mainImgEntry = null;
      let mainVidEl = null;

      const useLogoImage = p.isLogo && p.logoBg && p.logoBg.type === 'image';
      const bgConfig = useLogoImage ? p.logoBg : p.bg;

      if (bgConfig) {
        if (bgConfig.type === 'image' && bgConfig.filePath) {
          mainImgEntry = getImage(bgConfig.filePath);
        } else if (bgConfig.type === 'video' && bgConfig.filePath) {
          mainVidEl = getVideo(bgConfig.filePath, { loop: true, muted: true });
        }
      }

      if (!skipCleanup) {
        if (!preservePaths || !preservePaths.length) {
          videos.forEach((v, k) => {
            const kNorm = k.replace(/\\/g, '/');
            const bgPath = (p.bg && p.bg.filePath) ? p.bg.filePath.replace(/\\/g, '/') : '';
            const logoPath = (p.logoBg && p.logoBg.filePath) ? p.logoBg.filePath.replace(/\\/g, '/') : '';
            const smPath = (p.setlistMedia && p.setlistMedia.filePath) ? p.setlistMedia.filePath.replace(/\\/g, '/') : '';
            const usedAsBg = (p.bg && p.bg.type === 'video' && bgPath === kNorm) ||
                             (p.logoBg && p.logoBg.type === 'video' && logoPath === kNorm) ||
                             (p.setlistMedia && p.setlistMedia.type === 'video' && smPath === kNorm);
            if (!usedAsBg) {
              v.el.pause(); v.el.src = ''; if(v.el.parentNode) v.el.parentNode.removeChild(v.el); videos.delete(k);
            }
          });
        }
      }

      let sImg = null, sVid = null;
      if (p.setlistMedia) {
        if (p.setlistMedia.type === 'image' && p.setlistMedia.filePath) {
          const normalizedPath = p.setlistMedia.filePath.replace(/\\/g, '/');
          const targetSrc = `file://${normalizedPath}`;
          if (!setlistImg || setlistImg.src !== targetSrc) {
            setlistImg = new Image();
            setlistImg.crossOrigin = 'anonymous';
            setlistImg.onload = () => {
              if (onSetlistImageReady) { const cb = onSetlistImageReady; onSetlistImageReady = null; cb(); }
            };
            setlistImg.src = targetSrc;
          }
          sImg = setlistImg;
        } else if (p.setlistMedia.type === 'video' && p.setlistMedia.filePath) {
          sVid = getVideo(p.setlistMedia.filePath, { loop: true, muted: !hasAudio, autoPlay: false });
          if (sVid && onSetlistVideoReady) {
            const cb = onSetlistVideoReady; onSetlistVideoReady = null;
            const doCb = () => cb();
            if (sVid.readyState >= 2) { doCb(); }
            else { sVid.addEventListener('canplay', doCb, { once: true }); }
          }
        }
      } else {
        if (setlistVid) {
          const key = setlistVid._lumenFilePath;
          if (key) {
            const entry = videos.get(key.replace(/\\/g, '/'));
            if (entry) {
              entry.el.pause(); entry.el.src = ''; if(entry.el.parentNode) entry.el.parentNode.removeChild(entry.el); videos.delete(key.replace(/\\/g, '/'));
            }
          }
          setlistVid = null;
        }
        setlistImg = null;
      }

      return {
        mainVideo: mainVidEl,
        mainImage: mainImgEntry ? mainImgEntry.img : null,
        mainImageLoaded: mainImgEntry ? mainImgEntry.loaded : false,
        setlistVideo: sVid,
        setlistImage: sImg
      };
    }

    function syncVideo(filePath, currentTime, paused, forceSeek) {
      if (!filePath) return false;
      const key = filePath.replace(/\\/g, '/');
      const entry = videos.get(key);
      if (!entry) return false;

      const vid = entry.el;

      if (currentTime !== undefined && vid.duration && isFinite(vid.duration)) {
        const diff = Math.abs(vid.currentTime - currentTime);
        if (forceSeek || diff > 0.3) {
          try { vid.currentTime = currentTime; } catch(e) {}
        }
      }

      if (paused === true && !vid.paused) {
        vid.pause();
      } else if (paused === false && vid.paused) {
        vid.play().catch(() => {});
      }
      return true;
    }

    return { 
      getImage, getVideo, preloadVideo, stopAllVideos, stopVideo, 
      isVideoReady, getMediaForProjection, 
      setOnSetlistImageReady, setOnSetlistVideoReady, 
      syncVideo,
      _getEntry: (filePath) => {
        const key = (filePath || '').replace(/\\/g, '/');
        return videos.get(key) || null;
      }
    };
  }

  // ─── LIVE BG DETECTION ────────────────────────────────────────────────────
  const LIVE_BG_TYPES = new Set(['video']);
  const LIVE_ANIM_KEYS = new Set(['aurora', 'water', 'galaxy']);

  function isLiveBg(proj) {
    if (!proj) return false;
    if (proj.setlistMedia && proj.setlistMedia.type === 'video') return true;
    const activeBg = proj.isLogo && proj.logoBg ? proj.logoBg : proj.bg;
    if (!activeBg) return false;
    if (LIVE_BG_TYPES.has(activeBg.type)) return true;
    if (activeBg.type === 'anim' && LIVE_ANIM_KEYS.has(activeBg.key)) return true;
    return false;
  }

  // ─── ENGINE ───────────────────────────────────────────────────────────────
  function createProjectionEngine(canvasMain, canvasNext, opts) {
    opts = opts || {};
    const audioOwner = opts.outputMode ? 'projection' : 'control';
    const mediaManager = opts.mediaManager || createMediaManager({ audioOwner: audioOwner });

    let ctxMain = canvasMain.getContext('2d');
    let ctxNext = canvasNext.getContext('2d');
    let fadeAnim    = null;
    let pendingProj = null;
    let currentProj = null;
    let textFadeAnim = null;
    let bgFadeAnim = null;
    let bgTransitionInProgress = false;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio, 2);
      [canvasMain, canvasNext].forEach(c => {
        const rect = c.parentElement ? c.parentElement.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
        const w = rect.width || window.innerWidth;
        const h = rect.height || window.innerHeight;
        c.width  = w * dpr; c.height = h * dpr;
        c.style.width  = w + 'px'; c.style.height = h + 'px';
        c.dataset.logicalWidth  = String(w);
        c.dataset.logicalHeight = String(h);
        c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      });
      ctxMain = canvasMain.getContext('2d');
      ctxNext = canvasNext.getContext('2d');
    }

    function renderTo(proj, time) {
      currentProj = proj;
      const media = mediaManager.getMediaForProjection(proj);
      renderProjection(ctxMain, canvasMain, proj, time !== undefined ? time : performance.now()/1000, media, undefined, 0, 1, 0);
    }

    // ─── HELPERS PARA ESPERAR A QUE UN VIDEO ESTÉ LISTO ────────────────────
    function waitForVideoReady(filePath, timeoutMs = 10000) {
      return new Promise((resolve) => {
        if (!filePath) return resolve(false);
        if (mediaManager.isVideoReady(filePath)) return resolve(true);
        mediaManager.preloadVideo(filePath);
        const start = Date.now();
        const check = () => {
          if (mediaManager.isVideoReady(filePath)) return resolve(true);
          if (Date.now() - start > timeoutMs) {
            console.warn('[Engine] Timeout esperando video:', filePath);
            return resolve(false);
          }
          setTimeout(check, 100);
        };
        check();
      });
    }

    // ─── CROSSFADE GENERAL ──────────────────────────────────────────────────
    async function crossfadeTo(proj, duration, onDone) {
      // Cancelar cualquier animación previa
      if (fadeAnim) { cancelAnimationFrame(fadeAnim); fadeAnim = null; }
      if (textFadeAnim) { cancelAnimationFrame(textFadeAnim); textFadeAnim = null; }
      if (bgFadeAnim) { cancelAnimationFrame(bgFadeAnim); bgFadeAnim = null; }
      bgTransitionInProgress = false;

      fadeAnim = true;
      duration = duration || 400;

      if (proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        await waitForVideoReady(proj.bg.filePath);
      }
      if (proj.isLogo && proj.logoBg && proj.logoBg.type === 'video' && proj.logoBg.filePath) {
        await waitForVideoReady(proj.logoBg.filePath);
      }

      _executeCrossfade(proj, duration, onDone);
    }

    function _executeCrossfade(proj, duration, onDone) {
      const t0 = performance.now();
      const oldProj  = currentProj;
      const liveRedraw = isLiveBg(proj) || isLiveBg(oldProj);

      const preservePaths = [];
      if (oldProj && oldProj.bg && oldProj.bg.type === 'video' && oldProj.bg.filePath) {
        preservePaths.push(oldProj.bg.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        preservePaths.push(proj.bg.filePath.replace(/\\/g, '/'));
      }
      if (oldProj && oldProj.setlistMedia && oldProj.setlistMedia.type === 'video' && oldProj.setlistMedia.filePath) {
        preservePaths.push(oldProj.setlistMedia.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.setlistMedia && proj.setlistMedia.type === 'video' && proj.setlistMedia.filePath) {
        preservePaths.push(proj.setlistMedia.filePath.replace(/\\/g, '/'));
      }

      const mediaNext = mediaManager.getMediaForProjection(proj, preservePaths);
      renderProjection(ctxNext, canvasNext, proj, t0/1000, mediaNext);

      function animate(now) {
        const progress = Math.min((now - t0) / duration, 1);
        const ease = progress < 0.5 ? 2*progress*progress : 1 - Math.pow(-2*progress+2,2)/2;

        if (liveRedraw) {
          const t = now / 1000;
          if (oldProj) {
            // skipCleanup=true para preservar videos durante la transición
            const oldMedia = mediaManager.getMediaForProjection(oldProj, preservePaths, true);
            renderProjection(ctxMain, canvasMain, oldProj, t, oldMedia, undefined, 0, 1, 0);
          }
          // skipCleanup=true para preservar videos durante la transición
          const newMedia = mediaManager.getMediaForProjection(proj, preservePaths, true);
          renderProjection(ctxNext, canvasNext, proj, t, newMedia, undefined, 0, 1, 0);
        }

        canvasNext.style.opacity = ease;

        if (progress < 1) {
          fadeAnim = requestAnimationFrame(animate);
        } else {
          // Transición completa: ahora sí limpiar media no usado
          const finalMedia = mediaManager.getMediaForProjection(proj);
          renderProjection(ctxMain, canvasMain, proj, now/1000, finalMedia, undefined, 0, 1, 0);
          canvasNext.style.opacity = 0;
          currentProj = proj;
          fadeAnim = null;
          if (onDone) onDone();

          if (pendingProj) {
            const p = pendingProj; pendingProj = null;
            crossfadeTo(p.proj, p.duration, p.onDone);
          }
        }
      }
      fadeAnim = requestAnimationFrame(animate);
    }

    // ─── CROSSFADE DE TEXTO ──────────────────────────────────────────────────
    // FIX PRINCIPAL: Precargar media elements ANTES de la animación para evitar
    // que el video de fondo se pause al llamar getMediaForProjection en cada frame
    function crossfadeTextTo(proj, duration, onDone, transitionType) {
      // Cancelar cualquier animación previa
      if (fadeAnim) { cancelAnimationFrame(fadeAnim); fadeAnim = null; }
      if (textFadeAnim) { cancelAnimationFrame(textFadeAnim); textFadeAnim = null; }
      if (bgFadeAnim) { cancelAnimationFrame(bgFadeAnim); bgFadeAnim = null; }
      bgTransitionInProgress = false;

      duration = duration || 400;
      transitionType = transitionType || 'fade';
      const t0 = performance.now();
      const oldProj = currentProj ? JSON.parse(JSON.stringify(currentProj)) : null;
      currentProj = proj;

      // ─── FIX: Precargar media elements UNA SOLA VEZ antes de la animación ───
      // Esto evita que getMediaForProjection() sea llamado en cada frame,
      // lo cual causaba que el video de fondo se "tirara" al cambiar diapositivas
      const preservePaths = [];
      if (oldProj && oldProj.bg && oldProj.bg.type === 'video' && oldProj.bg.filePath) {
        preservePaths.push(oldProj.bg.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        preservePaths.push(proj.bg.filePath.replace(/\\/g, '/'));
      }
      if (oldProj && oldProj.setlistMedia && oldProj.setlistMedia.type === 'video' && oldProj.setlistMedia.filePath) {
        preservePaths.push(oldProj.setlistMedia.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.setlistMedia && proj.setlistMedia.type === 'video' && proj.setlistMedia.filePath) {
        preservePaths.push(proj.setlistMedia.filePath.replace(/\\/g, '/'));
      }

      // Precargar TODOS los media necesarios ANTES de iniciar la animación
      // skipCleanup=true para preservar videos durante la transición
      const oldMedia = oldProj ? mediaManager.getMediaForProjection(oldProj, preservePaths, true) : null;
      const newMedia = mediaManager.getMediaForProjection(proj, preservePaths, true);

      // Iniciar con canvas next transparente para mezcla suave
      canvasNext.style.opacity = 0;

      function animateText(now) {
        const elapsed = now - t0;
        const progress = Math.min(elapsed / duration, 1);
        const ease = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        let oldTextOpacity = 1, newTextOpacity = 0;
        let oldOffsetY = 0, newOffsetY = 0;
        let oldScale = 1, newScale = 1;
        let oldBlur = 0, newBlur = 0;

        switch (transitionType) {
          case 'slide-up':
            oldTextOpacity = 1 - ease; newTextOpacity = ease;
            oldOffsetY = -0.15 * ease; newOffsetY = 0.15 * (1 - ease);
            break;
          case 'slide-down':
            oldTextOpacity = 1 - ease; newTextOpacity = ease;
            oldOffsetY = 0.15 * ease; newOffsetY = -0.15 * (1 - ease);
            break;
          case 'scale':
            oldTextOpacity = 1 - ease; newTextOpacity = ease;
            oldScale = 1 - 0.2 * ease; newScale = 0.8 + 0.2 * ease;
            break;
          case 'blur':
            oldTextOpacity = 1 - ease; newTextOpacity = ease;
            oldBlur = ease; newBlur = 1 - ease;
            break;
          case 'fade':
          default:
            oldTextOpacity = 1 - ease; newTextOpacity = ease;
            break;
        }

        const t = now / 1000;

        // ─── FIX: Usar los media precargados en lugar de llamar getMediaForProjection ───
        // Esto evita que el video de fondo se pause al re-evaluar los elementos en cada frame
        if (oldProj) {
          renderProjection(ctxMain, canvasMain, oldProj, t, oldMedia, oldTextOpacity, oldOffsetY, oldScale, oldBlur);
        }
        renderProjection(ctxNext, canvasNext, proj, t, newMedia, newTextOpacity, newOffsetY, newScale, newBlur);

        // Animar la opacidad del canvas next para mezcla suave entre ambos estados
        canvasNext.style.opacity = ease;

        if (progress < 1) {
          textFadeAnim = requestAnimationFrame(animateText);
        } else {
          textFadeAnim = null;
          canvasNext.style.opacity = 0;
          // Render final con media frescos
          const finalMedia = mediaManager.getMediaForProjection(proj);
          renderProjection(ctxMain, canvasMain, proj, t, finalMedia, undefined, 0, 1, 0);
          if (onDone) onDone();
        }
      }
      textFadeAnim = requestAnimationFrame(animateText);
    }

    // ─── CROSSFADE DE FONDO ─────────────────────────────────────────────────
    async function crossfadeBgTo(proj, duration, onDone) {
      // Cancelar cualquier animación previa
      if (fadeAnim) { cancelAnimationFrame(fadeAnim); fadeAnim = null; }
      if (textFadeAnim) { cancelAnimationFrame(textFadeAnim); textFadeAnim = null; }
      if (bgFadeAnim) { cancelAnimationFrame(bgFadeAnim); bgFadeAnim = null; }
      bgTransitionInProgress = false;

      bgTransitionInProgress = true;
      duration = duration || 1200;

      if (proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        const ready = await waitForVideoReady(proj.bg.filePath);
        if (!ready) console.warn('[Engine] Video de fondo no listo, continuando de todos modos');
      }
      if (proj.isLogo && proj.logoBg && proj.logoBg.type === 'video' && proj.logoBg.filePath) {
        await waitForVideoReady(proj.logoBg.filePath);
      }
      if (currentProj && currentProj.bg && currentProj.bg.type === 'video' && currentProj.bg.filePath) {
        mediaManager.preloadVideo(currentProj.bg.filePath, { loop: true });
      }

      _executeCrossfadeBg(proj, duration, onDone);
    }

    function _executeCrossfadeBg(proj, duration, onDone) {
      if (!bgTransitionInProgress) return;
      if (bgFadeAnim && bgFadeAnim !== true) {
        cancelAnimationFrame(bgFadeAnim);
      }
      canvasNext.style.opacity = 0;
      const t0 = performance.now();
      const oldProj = currentProj ? JSON.parse(JSON.stringify(currentProj)) : null;
      currentProj = proj;

      const needsLiveRedraw = isLiveBg(proj) || isLiveBg(oldProj);

      const preservePaths = [];
      if (oldProj && oldProj.bg && oldProj.bg.type === 'video' && oldProj.bg.filePath) {
        preservePaths.push(oldProj.bg.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        preservePaths.push(proj.bg.filePath.replace(/\\/g, '/'));
      }
      if (oldProj && oldProj.setlistMedia && oldProj.setlistMedia.type === 'video' && oldProj.setlistMedia.filePath) {
        preservePaths.push(oldProj.setlistMedia.filePath.replace(/\\/g, '/'));
      }
      if (proj && proj.setlistMedia && proj.setlistMedia.type === 'video' && proj.setlistMedia.filePath) {
        preservePaths.push(proj.setlistMedia.filePath.replace(/\\/g, '/'));
      }

      preservePaths.forEach(p => {
        const entry = mediaManager._getEntry(p);
        if (entry && entry.el) {
          if (entry.el.paused) {
            entry.el.play().catch(() => {});
          }
          if (entry.el.readyState < 2) {
            entry.el.load();
          }
        }
      });

      if (proj.bg && proj.bg.type === 'video' && proj.bg.filePath) {
        mediaManager.preloadVideo(proj.bg.filePath, { loop: true });
      }

      if (oldProj) {
        // skipCleanup=true para preservar videos durante la transición
        const oldMedia = mediaManager.getMediaForProjection(oldProj, preservePaths, true);
        renderProjection(ctxMain, canvasMain, oldProj, t0/1000, oldMedia, undefined, 0, 1, 0);
      }
      // skipCleanup=true para preservar videos durante la transición
      const newMedia = mediaManager.getMediaForProjection(proj, preservePaths, true);
      renderProjection(ctxNext, canvasNext, proj, t0/1000, newMedia, undefined, 0, 1, 0);

      // Precargar media elements ANTES de la animación para evitar
      // llamadas repetidas a getMediaForProjection en cada frame
      let oldMediaCached = null, newMediaCached = null;
      if (needsLiveRedraw) {
        if (oldProj) {
          oldMediaCached = mediaManager.getMediaForProjection(oldProj, preservePaths, true);
        }
        newMediaCached = mediaManager.getMediaForProjection(proj, preservePaths, true);
      }

      function animateBg(now) {
        const elapsed = now - t0;
        const progress = Math.min(elapsed / duration, 1);
        const ease = progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2;

        if (needsLiveRedraw) {
          const t = now / 1000;
          if (oldProj && oldMediaCached) {
            renderProjection(ctxMain, canvasMain, oldProj, t, oldMediaCached, undefined, 0, 1, 0);
          }
          if (newMediaCached) {
            renderProjection(ctxNext, canvasNext, proj, t, newMediaCached, undefined, 0, 1, 0);
          }
        }

        canvasNext.style.opacity = ease;

        if (progress < 1) {
          bgFadeAnim = requestAnimationFrame(animateBg);
        } else {
          bgFadeAnim = null;
          bgTransitionInProgress = false;
          canvasNext.style.opacity = 0;
          const finalMedia = mediaManager.getMediaForProjection(proj);
          renderProjection(ctxMain, canvasMain, proj, now/1000, finalMedia, undefined, 0, 1, 0);

          if (proj.bg && proj.bg.type === 'image' && proj.bg.filePath) {
            const bgSrc = proj.bg.filePath;
            mediaManager.getImage(bgSrc, () => {
              if (currentProj && currentProj.bg && currentProj.bg.filePath === bgSrc) {
                const m = mediaManager.getMediaForProjection(currentProj);
                renderProjection(ctxMain, canvasMain, currentProj, performance.now()/1000, m, undefined, 0, 1, 0);
              }
            });
          }

          if (onDone) onDone();
        }
      }
      bgFadeAnim = requestAnimationFrame(animateBg);
    }

    function loop(needsRedrawFn, currentProjFn) {
      let lastFrameTime = 0;
      const VIDEO_FPS = 30;
      const VIDEO_FRAME_INTERVAL = 1000 / VIDEO_FPS;

      function tick(now) {
        const needsAnim = needsRedrawFn && needsRedrawFn();
        if (!fadeAnim && !textFadeAnim && !bgTransitionInProgress && needsAnim) {
          const p = currentProjFn ? currentProjFn() : null;
          const isVideo = p && (p.setlistMedia && p.setlistMedia.type === 'video' ||
                               p.bg && p.bg.type === 'video');

          if (isVideo) {
            if (now - lastFrameTime >= VIDEO_FRAME_INTERVAL) {
              lastFrameTime = now;
              renderTo(p, now/1000);
            }
          } else {
            renderTo(p, now/1000);
          }
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }

    function isBusy() { return !!fadeAnim || !!textFadeAnim || !!bgFadeAnim || bgTransitionInProgress; }

    return { 
      resize, renderTo, crossfadeTo, crossfadeTextTo, crossfadeBgTo,
      loop, isBusy, mediaManager 
    };
  }

  // ─── Serialización ────────────────────────────────────────────────────────
  function serializeProjectionState(proj, transitionType) {
    return {
      text: proj.text || '', ref: proj.ref || '',
      isBlack: !!proj.isBlack, isLogo: !!proj.isLogo, hideLyrics: !!proj.hideLyrics,
      settings: proj.settings ? { ...proj.settings } : {},
      bg: proj.bg ? { key: proj.bg.key, type: proj.bg.type, color: proj.bg.color, filePath: proj.bg.filePath } : { key: 'aurora', type: 'anim' },
      logoBg: proj.logoBg ? { key: proj.logoBg.key, type: proj.logoBg.type, color: proj.logoBg.color, filePath: proj.logoBg.filePath } : null,
      setlistMedia: proj.setlistMedia ? {
        type: proj.setlistMedia.type, filePath: proj.setlistMedia.filePath,
        zoom: proj.setlistMedia.zoom, offsetX: proj.setlistMedia.offsetX, offsetY: proj.setlistMedia.offsetY,
        currentTime: proj.setlistMedia.currentTime, paused: proj.setlistMedia.paused
      } : null,
      bibleVersion: proj.bibleVersion || null,
      _transitionType: transitionType || 'auto'
    };
  }

  function deserializeProjectionState(data) {
    return {
      text: data.text || '', ref: data.ref || '',
      isBlack: !!data.isBlack, isLogo: !!data.isLogo, hideLyrics: !!data.hideLyrics,
      settings: data.settings || {},
      bg: data.bg || { key: 'aurora', type: 'anim' },
      logoBg: data.logoBg || null,
      setlistMedia: data.setlistMedia ? {
        type: data.setlistMedia.type, filePath: data.setlistMedia.filePath,
        zoom: data.setlistMedia.zoom || 1,
        // ─── OFFSETS NORMALIZADOS ─────────────────────────────────────────
        // offsetNormX/Y son coordenadas normalizadas [-1, 1] relativas al
        // tamaño base de la imagen. Permiten sincronización perfecta entre
        // previsualización y proyección con diferentes resoluciones.
        offsetNormX: data.setlistMedia.offsetNormX !== undefined ? data.setlistMedia.offsetNormX : 0,
        offsetNormY: data.setlistMedia.offsetNormY !== undefined ? data.setlistMedia.offsetNormY : 0,
        // offsetX/Y en pixels se mantienen para compatibilidad con versiones
        // anteriores y para la previsualización local
        offsetX: data.setlistMedia.offsetX || 0, offsetY: data.setlistMedia.offsetY || 0,
        currentTime: data.setlistMedia.currentTime, paused: data.setlistMedia.paused
      } : null,
      bibleVersion: data.bibleVersion || null
    };
  }

  // ─── Export ───────────────────────────────────────────────────────────────
  window.Renderer = {
    getCanvasLogicalSize,
    renderProjection,
    drawBackground,
    drawText,
    drawSetlistMedia,
    createMediaManager,
    createProjectionEngine,
    serializeProjectionState,
    deserializeProjectionState
  };

})();