import React, { useEffect, useRef, useState } from 'react';

const preload = async (src) => {
  if (!src) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timeout); resolve(value); };
    const timeout = setTimeout(() => finish(false), 8000);
    const image = new Image();
    image.onload = () => {
      // The load event means the complete resource is available. Decode is
      // requested opportunistically, but must never block the atomic swap:
      // some large PNG/SVG decoders leave decode() pending after load.
      if (image.decode) image.decode().catch(() => {});
      finish(true);
    };
    image.onerror = () => finish(false);
    image.src = src;
  });
};

const prepareAnnouncement = async announcement => {
  if (!announcement) return null;
  const images = [announcement.backgroundImageUrl, announcement.headerImageUrl, announcement.topImageUrl, announcement.imageUrl, ...(announcement.speakers || []).map(speaker => speaker.imageUrl)].filter(Boolean);
  await Promise.all([
    Promise.resolve(document.fonts?.load('600 18px Archivo')),
    Promise.resolve(document.fonts?.load('600 16px Archivo')),
    ...images.map(preload)
  ]);
  return announcement;
};

export function OptimizedSlideDisplay({ day, orientation, apiUrl, defaults, AnnouncementOverlay }) {
  const defaultItems = defaults(day).map((imageUrl, index) => ({ _id: `default-${day}-${index}`, imageUrl, title: `Day ${day} default slide ${index + 1}` }));
  const preparedImagesRef = useRef(new Map());
  const [slides, setSlides] = useState(defaultItems);
  const [duration, setDuration] = useState(8);
  const [index, setIndex] = useState(0);
  const [announcement, setAnnouncement] = useState(null);
  const announcementRef = useRef(null);
  const announcementTimerRef = useRef(null);

  const prepareImage = async src => {
    if (!src) return false;
    if (preparedImagesRef.current.get(src)) return true;
    const ready = await preload(src);
    if (ready) preparedImagesRef.current.set(src, true);
    return ready;
  };

  const prepareSlides = async items => {
    const ready = await Promise.all(items.map(async item => (await prepareImage(item.imageUrl)) ? item : null));
    return ready.filter(Boolean);
  };

  const hideAnnouncement = () => {
    if (announcementTimerRef.current) clearTimeout(announcementTimerRef.current);
    announcementTimerRef.current = null;
    announcementRef.current = null;
    setAnnouncement(null);
  };

  const showPreparedAnnouncement = ready => {
    if (!ready || announcementRef.current?._id === ready._id) return;
    if (announcementTimerRef.current) clearTimeout(announcementTimerRef.current);
    announcementRef.current = ready;
    setAnnouncement(ready);
    const seconds = Number(ready.durationSeconds || 300);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (announcementRef.current?._id !== ready._id) return;
      announcementTimerRef.current = setTimeout(() => {
        if (announcementRef.current?._id === ready._id) hideAnnouncement();
      }, seconds * 1000);
    }));
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [slideResponse, configResponse, announcementResponse] = await Promise.all([
          fetch(`${apiUrl}/api/slides?day=${day}&orientation=${orientation}`),
          fetch(`${apiUrl}/api/slide-config/${day}`),
          fetch(`${apiUrl}/api/announcements/active?screenId=all&orientation=${orientation}&lang=en`)
        ]);
        const uploaded = slideResponse.ok ? await slideResponse.json() : [];
        const config = configResponse.ok ? await configResponse.json() : {};
        const announcements = announcementResponse.ok ? await announcementResponse.json() : [];
        if (!active) return;
        const headerPromise = prepareImage(day === 1 ? '/assets/header1.png' : '/assets/header2.png');
        const slidePromise = prepareSlides(uploaded.length ? uploaded : defaultItems);
        const announcementPromise = prepareAnnouncement(announcements[0] || null).then(ready => { if (active && ready) showPreparedAnnouncement(ready); return ready; });
        const [headerReady, valid] = await Promise.all([headerPromise, slidePromise]);
        if (active && headerReady && valid.length) {
          setSlides(valid);
          setIndex(0);
        }
        if (config.durationSeconds) setDuration(Number(config.durationSeconds));
        await announcementPromise;
      } catch {}
    };
    const refreshAnnouncement = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/announcements/active?screenId=all&orientation=${orientation}&lang=en`);
        if (!response.ok) return;
        const data = await response.json();
        const ready = await prepareAnnouncement(data[0] || null);
        if (active && ready) showPreparedAnnouncement(ready);
        if (active && !ready && announcementRef.current) hideAnnouncement();
      } catch {}
    };
    load();
    const timer = setInterval(refreshAnnouncement, 5000);
    return () => { active = false; clearInterval(timer); if (announcementTimerRef.current) clearTimeout(announcementTimerRef.current); };
  }, [apiUrl, day, orientation]);

  useEffect(() => {
    if (slides.length < 2) return undefined;
    let active = true;
    const advance = async () => {
      const next = slides[(index + 1) % slides.length];
      if (!(await prepareImage(next.imageUrl)) || !active) return;
      setIndex((index + 1) % slides.length);
    };
    const timer = setTimeout(advance, duration * 1000);
    return () => { active = false; clearTimeout(timer); };
  }, [slides, index, duration]);

  return <div className="public-standalone"><div className="content display-content"><div className="public-frame landscape slide-frame">
    <div className="slide-section-image slide-header-image"><img src={day === 1 ? '/assets/header1.png' : '/assets/header2.png'} alt={`Day ${day} header`} /></div>
    <div className="slide-canvas"><img src={slides[index].imageUrl} alt={slides[index].title} /></div>
    <AnnouncementOverlay announcement={announcement} />
  </div></div></div>;
}
