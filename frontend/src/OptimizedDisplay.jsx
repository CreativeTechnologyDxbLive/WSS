import React, { useEffect, useRef, useState } from 'react';

const preload = async (src) => {
  if (!src) return true;
  return new Promise(resolve => {
    let settled = false;
    const finish = value => { if (settled) return; settled = true; clearTimeout(timeout); resolve(value); };
    const timeout = setTimeout(() => finish(false), 8000);
    const image = new Image();
    image.onload = async () => { try { if (image.decode) await image.decode(); } catch {} finish(true); };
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
  const [slides, setSlides] = useState(defaults(day).map((imageUrl, index) => ({ _id: `default-${day}-${index}`, imageUrl, title: `Day ${day} default slide ${index + 1}` })));
  const [duration, setDuration] = useState(8);
  const [index, setIndex] = useState(0);
  const [announcement, setAnnouncement] = useState(null);
  const announcementRef = useRef(null);
  const announcementTimerRef = useRef(null);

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
        const announcementPromise = prepareAnnouncement(announcements[0] || null).then(ready => { if (active && ready) showPreparedAnnouncement(ready); return ready; });
        if (uploaded.length) {
          const valid = (await Promise.all(uploaded.map(async item => (await preload(item.imageUrl)) ? item : null))).filter(Boolean);
          if (valid.length && active) setSlides(valid);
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
    const timer = setInterval(() => setIndex(value => (value + 1) % slides.length), duration * 1000);
    return () => clearInterval(timer);
  }, [slides.length, duration]);

  return <div className="public-standalone"><div className="content display-content"><div className="public-frame landscape slide-frame">
    <div className="slide-section-image slide-header-image"><img src={day === 1 ? '/assets/header1.png' : '/assets/header2.png'} alt={`Day ${day} header`} /></div>
    <div className="slide-canvas"><img src={slides[index].imageUrl} alt={slides[index].title} /></div>
    <AnnouncementOverlay announcement={announcement} />
  </div></div></div>;
}
