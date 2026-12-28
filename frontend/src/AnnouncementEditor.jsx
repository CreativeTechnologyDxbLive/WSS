import React, { useEffect, useState } from 'react';

function uploadBinary(apiUrl, auth, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${apiUrl}/api/media/binary?name=${encodeURIComponent(file.name)}`);
    Object.entries({ ...auth(), 'Content-Type': file.type || 'application/octet-stream' }).forEach(([key, value]) => request.setRequestHeader(key, value));
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
    request.onload = () => { try { const body = JSON.parse(request.responseText || '{}'); if (request.status >= 200 && request.status < 300) resolve(body); else reject(Error(body.error || 'Image upload failed')); } catch { reject(Error('Image upload failed')); } };
    request.onerror = () => reject(Error('Image upload failed'));
    request.send(file);
  });
}

function MediaPickerModal({ apiUrl, auth, onClose, onSelect }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const limit = 24;
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(limit) });
        if (query.trim()) params.set('q', query.trim());
        const response = await fetch(`${apiUrl}/api/media?${params}`, { headers: auth() });
        const body = response.ok ? await response.json() : { items: [], total: 0 };
        if (active) { setItems(Array.isArray(body) ? body : body.items || []); setTotal(Array.isArray(body) ? body.length : Number(body.total || 0)); }
      } catch { if (active) { setItems([]); setTotal(0); } } finally { if (active) setLoading(false); }
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [apiUrl, page, query]);
  const pages = Math.max(1, Math.ceil(total / limit));
  return <div className="media-picker-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><div className="media-picker-modal" role="dialog" aria-modal="true" aria-label="Choose from media library">
    <div className="media-picker-head"><div><h3>Media Library</h3><p>Select an existing image without uploading it again.</p></div><button type="button" className="outline" onClick={onClose}>Close</button></div>
    <input className="media-picker-search" placeholder="Search filename" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} />
    {loading ? <div className="media-picker-empty">Loading media…</div> : items.length ? <div className="media-picker-grid">{items.map(item => <button type="button" className={`media-picker-item ${selected?._id === item._id ? 'selected' : ''}`} key={item._id} onClick={() => setSelected(item)}><img src={item.url} alt={item.name} /><small title={item.name}>{item.name}</small></button>)}</div> : <div className="media-picker-empty">No images found.</div>}
    <div className="media-picker-footer"><span>{total} image{total === 1 ? '' : 's'}</span><div className="media-picker-pages"><button type="button" className="outline" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" className="outline" disabled={page >= pages} onClick={() => setPage(value => value + 1)}>Next</button></div><button type="button" className="primary" disabled={!selected} onClick={() => onSelect(selected)}>Select Image</button></div>
  </div></div>;
}

function ImageSourceField({ label, value, preview, onUpload, onOpenLibrary, onRemove, uploading, progress }) {
  return <div className="image-source-field"><b>{label}</b>{(preview || value) && <img className="image-source-preview" src={preview || value} alt={label} />}{uploading && <div className="image-upload-progress"><span>Uploading… {progress}%</span><i><em style={{ width: `${progress}%` }} /></i></div>}<div className="image-source-actions"><label className="outline">Upload new image<input hidden type="file" accept="image/png,image/jpeg,image/svg+xml" onChange={onUpload} disabled={uploading} /></label><button type="button" className="outline" onClick={onOpenLibrary} disabled={uploading}>Choose from media library</button>{(preview || value) && <button type="button" className="remove-media" onClick={onRemove}>Remove</button>}</div></div>;
}

export function ManagedAnnouncementEditor({ initial, onDone, apiUrl, auth, emptyForm, AnnouncementPreview }) {
  const [form, setForm] = useState(() => { const value = initial || emptyForm(); return { ...value, scheduledAt: value.scheduledAt ? new Date(value.scheduledAt).toISOString().slice(0, 16) : '', expiresAt: value.expiresAt ? new Date(value.expiresAt).toISOString().slice(0, 16) : '' }; });
  const [files, setFiles] = useState({ header: null, top: null, background: null, image: null, speakers: [] });
  const [uploading, setUploading] = useState({});
  const [picker, setPicker] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const edit = Boolean(form._id);
  const update = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const imageKey = (key, index) => index === undefined ? key : `${key}-${index}`;
  const choose = async (key, event, index) => {
    const file = event.target.files?.[0]; if (!file) return;
    const stateKey = imageKey(key, index); setUploading(current => ({ ...current, [stateKey]: 0 }));
    try {
      const item = await uploadBinary(apiUrl, auth, file, progress => setUploading(current => ({ ...current, [stateKey]: progress })));
      if (index === undefined) { const field = key === 'header' ? 'headerImageUrl' : key === 'top' ? 'topImageUrl' : key === 'background' ? 'backgroundImageUrl' : 'imageUrl'; update(field, item.url); setFiles(current => ({ ...current, [key]: item.url })); }
      else { update('speakers', form.speakers.map((speaker, itemIndex) => itemIndex === index ? { ...speaker, imageUrl: item.url } : speaker)); setFiles(current => { const speakers = [...current.speakers]; speakers[index] = item.url; return { ...current, speakers }; }); }
    } catch (error) { setMessage(error.message); } finally { setUploading(current => { const next = { ...current }; delete next[stateKey]; return next; }); event.target.value = ''; }
  };
  const selectMedia = (key, url, index) => { if (index === undefined) { const field = key === 'header' ? 'headerImageUrl' : key === 'top' ? 'topImageUrl' : key === 'background' ? 'backgroundImageUrl' : 'imageUrl'; update(field, url); setFiles(current => ({ ...current, [key]: url })); } else { update('speakers', form.speakers.map((speaker, itemIndex) => itemIndex === index ? { ...speaker, imageUrl: url } : speaker)); setFiles(current => { const speakers = [...current.speakers]; speakers[index] = url; return { ...current, speakers }; }); } setPicker(null); };
  const remove = (key, index) => { if (index === undefined) { const field = key === 'header' ? 'headerImageUrl' : key === 'top' ? 'topImageUrl' : key === 'background' ? 'backgroundImageUrl' : 'imageUrl'; update(field, ''); setFiles(current => ({ ...current, [key]: null })); } else { update('speakers', form.speakers.map((speaker, itemIndex) => itemIndex === index ? { ...speaker, imageUrl: '' } : speaker)); setFiles(current => { const speakers = [...current.speakers]; speakers[index] = null; return { ...current, speakers }; }); } };
  const save = async status => {
    setSaving(true); setMessage('');
    try {
      const payload = { name: form.name, title: { en: form.titleEn, ar: form.titleAr }, headerText: { en: form.headerEn, ar: form.headerAr }, description: { en: form.descriptionEn, ar: form.descriptionAr }, headerImageUrl: form.headerImageUrl || '', topImageUrl: form.topImageUrl || '', backgroundImageUrl: form.backgroundImageUrl || '', imageUrl: form.imageUrl || '', speakers: form.speakers.map(speaker => ({ name: { en: speaker.nameEn, ar: speaker.nameAr }, position: { en: speaker.positionEn, ar: speaker.positionAr }, imageUrl: speaker.imageUrl || '' })), showSpeakers: form.showSpeakers, presentationMode: form.presentationMode, topImageFit: form.topImageFit, topImagePosition: form.topImagePosition, headerFontSize: Number(form.headerFontSize), descriptionFontSize: Number(form.descriptionFontSize), headerColor: form.headerColor, descriptionColor: form.descriptionColor, speakerNameColor: form.speakerNameColor, speakerBioColor: form.speakerBioColor, speakerNameFontSize: Number(form.speakerNameFontSize), speakerBioFontSize: Number(form.speakerBioFontSize), speakerNameFontFamily: form.speakerNameFontFamily, speakerNameFontWeight: Number(form.speakerNameFontWeight), speakerNameLineHeight: Number(form.speakerNameLineHeight), speakerBioFontFamily: form.speakerBioFontFamily, speakerBioFontWeight: Number(form.speakerBioFontWeight), speakerBioLineHeight: Number(form.speakerBioLineHeight), backgroundColor: form.backgroundColor, scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : new Date().toISOString(), expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : new Date(Date.now() + Number(form.durationSeconds || 300) * 1000).toISOString(), durationSeconds: Number(form.durationSeconds || 300), priority: Number(form.priority || 1), targetLanguage: form.targetLanguage, targetOrientation: form.targetOrientation, displayType: 'fullscreen', status };
      const response = await fetch(`${apiUrl}/api/announcements${edit ? `/${form._id}` : ''}`, { method: edit ? 'PUT' : 'POST', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const item = await response.json(); if (!response.ok) throw Error(item.error || 'Unable to save announcement'); setMessage('Saved'); onDone(item);
    } catch (error) { setMessage(error.message); } finally { setSaving(false); }
  };
  const field = (label, key, type = 'text') => <label>{label}<input type={type} value={form[key] || ''} onChange={event => update(key, event.target.value)} /></label>;
  const image = (label, key, fieldName, index) => { const preview = index === undefined ? files[key] : files.speakers[index]; const value = index === undefined ? form[fieldName] : form.speakers[index]?.imageUrl; const stateKey = imageKey(key, index); return <ImageSourceField label={label} value={value} preview={preview} uploading={uploading[stateKey] !== undefined} progress={uploading[stateKey] || 0} onUpload={event => choose(key, event, index)} onOpenLibrary={() => setPicker({ key, index })} onRemove={() => remove(key, index)} />; };
  const addSpeaker = () => update('speakers', [...form.speakers, { nameEn: '', nameAr: '', positionEn: '', positionAr: '', imageUrl: '' }]);
  return <div className="announcement-composer"><div className="composer-head"><div><h3>{edit ? 'Edit announcement' : 'Create announcement'}</h3><p>Existing images are preserved until you replace or remove them.</p></div><button className="outline" onClick={onDone}>Back to announcements</button></div>{field('Announcement name', 'name')}<div className="announcement-mode"><label><input type="radio" checked={form.presentationMode === 'content'} onChange={() => update('presentationMode', 'content')} /> Header image + content</label><label><input type="radio" checked={form.presentationMode === 'image'} onChange={() => update('presentationMode', 'image')} /> Full image</label></div>{form.presentationMode === 'content' ? <><div className="composer-grid">{field('Header text (EN)', 'headerEn')}{field('Header text (AR)', 'headerAr')}{field('Title (EN)', 'titleEn')}{field('Title (AR)', 'titleAr')}<label>Description (EN)<textarea rows="4" value={form.descriptionEn || ''} onChange={event => update('descriptionEn', event.target.value)} /></label><label>Description (AR)<textarea dir="rtl" rows="4" value={form.descriptionAr || ''} onChange={event => update('descriptionAr', event.target.value)} /></label></div><div className="announcement-style-grid">{field('Title size (px)', 'headerFontSize', 'number')}{field('Description size (px)', 'descriptionFontSize', 'number')}<label>Title color<input type="color" value={form.headerColor} onChange={event => update('headerColor', event.target.value)} /></label><label>Description color<input type="color" value={form.descriptionColor} onChange={event => update('descriptionColor', event.target.value)} /></label><label>Background color<input type="color" value={form.backgroundColor} onChange={event => update('backgroundColor', event.target.value)} /></label></div><div className="announcement-image-grid">{image('Announcement header image', 'header', 'headerImageUrl')}{image('Top image before content', 'top', 'topImageUrl')}{image('Background image', 'background', 'backgroundImageUrl')}</div><div className="speaker-editor"><div className="speaker-editor-head"><b>Speakers</b><button type="button" className="outline" onClick={addSpeaker}>Add speaker</button></div>{form.speakers.map((speaker, index) => <div className="speaker-editor-row" key={index}>{['nameEn', 'positionEn', 'nameAr', 'positionAr'].map(key => <label key={key}>{key.replace('En', ' EN').replace('Ar', ' AR')}<input value={speaker[key] || ''} onChange={event => update('speakers', form.speakers.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: event.target.value } : item))} /></label>)}{image('Speaker image', 'speakers', 'imageUrl', index)}</div>)}</div></> : image('Full announcement image', 'image', 'imageUrl')}<div className="composer-grid">{field('Publish time (UAE)', 'scheduledAt', 'datetime-local')}{field('Expiration time (UAE)', 'expiresAt', 'datetime-local')}{field('Duration (seconds)', 'durationSeconds', 'number')}{field('Priority', 'priority', 'number')}<label>Language<select value={form.targetLanguage} onChange={event => update('targetLanguage', event.target.value)}><option value="both">English and Arabic</option><option value="en">English</option><option value="ar">Arabic</option></select></label><label>Orientation<select value={form.targetOrientation} onChange={event => update('targetOrientation', event.target.value)}><option value="both">Both orientations</option><option value="landscape">16:9 Landscape</option><option value="portrait">9:16 Portrait</option></select></label></div><AnnouncementPreview form={form} files={files}/><div className="composer-actions"><button className="outline" disabled={saving || Object.keys(uploading).length > 0} onClick={() => save('draft')}>Save draft</button><button className="primary" disabled={saving || Object.keys(uploading).length > 0} onClick={() => save(form.scheduledAt ? 'scheduled' : 'published')}>{saving ? 'Saving…' : edit ? 'Save changes' : 'Save announcement'}</button></div>{message && <div className="composer-message">{message}</div>}{picker && <MediaPickerModal apiUrl={apiUrl} auth={auth} onClose={() => setPicker(null)} onSelect={item => selectMedia(picker.key, item.url, picker.index)} />}</div>;
}
