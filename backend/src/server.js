import express from 'express';
import cors from 'cors';
import http from 'http';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const runtimeDir = path.dirname(fileURLToPath(import.meta.url));
const envCandidates = [path.join(runtimeDir, '../.env'), path.join(runtimeDir, '.env'), path.join(process.cwd(), '.env'), path.join(process.cwd(), 'backend/.env')];
const envFile = envCandidates.find(file => fs.existsSync(file));
if (envFile) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

const app = express();
app.set('trust proxy', true);
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' } });
app.use(cors()); app.use(express.json({ limit: '400mb' }));
const uploadRoot = fs.existsSync(path.join(runtimeDir, 'uploads')) ? path.join(runtimeDir, 'uploads') : path.join(runtimeDir, '../uploads');
const slideUploadRoot = path.join(uploadRoot, 'slides');
fs.mkdirSync(slideUploadRoot, { recursive: true });
app.use('/uploads', express.static(uploadRoot));

app.post('/api/auth/login', (req, res) => {
  const email = req.body?.email;
  const password = req.body?.password;
  const validEmail = process.env.ADMIN_EMAIL || 'admin@wss2026.ae';
  const validPassword = process.env.ADMIN_PASSWORD || 'wss2026-admin';
  if (email !== validEmail || password !== validPassword || !process.env.JWT_SECRET) {
    return res.status(401).json({ error: 'Invalid administrator credentials' });
  }
  const token = jwt.sign({ sub: email, role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, user: { email, role: 'superadmin' } });
});

const requireAdmin = (req, res, next) => {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token || !process.env.JWT_SECRET) return res.status(401).json({ error: 'Authentication required' });
  try {
    const user = jwt.verify(token, process.env.JWT_SECRET);
    if (!['admin', 'superadmin'].includes(user.role)) return res.status(403).json({ error: 'Admin permission required' });
    req.user = user; next();
  } catch { res.status(401).json({ error: 'Invalid or expired token' }); }
};

const multilingual = { en: { type: String, default: '' }, ar: { type: String, default: '' } };
const sessionSchema = new mongoose.Schema({ title: multilingual, description: multilingual, eventDay: Number, startTime: Date, endTime: Date, stageId: mongoose.Schema.Types.ObjectId, categoryId: mongoose.Schema.Types.ObjectId, speakerIds: [mongoose.Schema.Types.ObjectId], status: { type: String, default: 'scheduled' }, bannerUrl: String, isPublished: { type: Boolean, default: false } }, { timestamps: true });
sessionSchema.index({ eventDay: 1, startTime: 1 });
const announcementSpeaker = new mongoose.Schema({ name: multilingual, position: multilingual, imageUrl: { type: String, default: '' } }, { _id: false });
const announcementSchema = new mongoose.Schema({ title: multilingual, description: multilingual, headerText: multilingual, speakerText: multilingual, speakers: { type: [announcementSpeaker], default: [] }, showHeader: { type: Boolean, default: true }, bannerUrl: String, imageUrl: { type: String, default: '' }, headerImageUrl: { type: String, default: '' }, topImageUrl: { type: String, default: '' }, topImageFit: { type: String, enum: ['cover','contain'], default: 'cover' }, topImagePosition: { type: String, default: 'center top' }, backgroundImageUrl: { type: String, default: '' }, backgroundColor: { type: String, default: '#f5f0ea' }, headerColor: { type: String, default: '#121e4d' }, descriptionColor: { type: String, default: '#4f6191' }, headerFontSize: { type: Number, min: 10, max: 160, default: 34 }, descriptionFontSize: { type: Number, min: 8, max: 80, default: 18 }, showSpeakers: { type: Boolean, default: false }, speakerIds: [mongoose.Schema.Types.ObjectId], speakerImageUrl: { type: String, default: '' }, presentationMode: { type: String, enum: ['content','image'], default: 'content' }, sessionId: mongoose.Schema.Types.ObjectId, scheduledAt: Date, expiresAt: Date, durationSeconds: Number, priority: { type: Number, default: 1 }, targetScreenIds: [mongoose.Schema.Types.ObjectId], targetScreenGroupId: mongoose.Schema.Types.ObjectId, targetLanguage: { type: String, enum: ['en','ar','both'], default: 'both' }, targetOrientation: { type: String, enum: ['landscape','portrait','both'], default: 'both' }, displayType: { type: String, enum: ['popup','fullscreen'], default: 'fullscreen' }, status: { type: String, enum: ['draft','scheduled','published','stopped','expired'], default: 'draft' } }, { timestamps: true });
announcementSchema.index({ status: 1, scheduledAt: 1, expiresAt: 1 });
announcementSchema.add({ imageUrl: { type: String, default: '' }, presentationMode: { type: String, enum: ['content','image'], default: 'content' } });
announcementSchema.add({ speakerNameColor: { type: String, default: '#121e4d' }, speakerBioColor: { type: String, default: '#d98d57' }, speakerNameFontSize: { type: Number, min: 8, max: 80, default: 18 }, speakerBioFontSize: { type: Number, min: 8, max: 60, default: 13 }, speakerNameFontFamily: { type: String, default: 'Archivo' }, speakerNameFontWeight: { type: Number, min: 100, max: 900, default: 600 }, speakerNameLineHeight: { type: Number, min: 8, max: 100, default: 20 }, speakerBioFontFamily: { type: String, default: 'Archivo' }, speakerBioFontWeight: { type: Number, min: 100, max: 900, default: 600 }, speakerBioLineHeight: { type: Number, min: 8, max: 100, default: 16 } });
const speakerSchema = new mongoose.Schema({ name: multilingual, designation: multilingual, organisation: multilingual, imageUrl: String, imageMeta: mongoose.Schema.Types.Mixed }, { timestamps: true });
const slideSchema = new mongoose.Schema({ day: { type: Number, min: 1, max: 3, required: true }, orientation: { type: String, enum: ['landscape', 'portrait'], default: 'landscape' }, imageUrl: { type: String, required: true }, title: { type: String, default: '' }, sortOrder: { type: Number, default: 0 }, isPublished: { type: Boolean, default: true } }, { timestamps: true });
slideSchema.index({ day: 1, orientation: 1, sortOrder: 1 });
const slideConfigSchema = new mongoose.Schema({ day: { type: Number, min: 1, max: 3, unique: true, required: true }, durationSeconds: { type: Number, min: 1, max: 3600, default: 8 }, headerMode: { type: String, enum: ['content', 'image'], default: 'content' }, headerImageUrl: { type: String, default: '' }, showTop: { type: Boolean, default: true }, topImageUrl: { type: String, default: '' }, topLogoUrl: { type: String, default: '' }, topText: { type: String, default: 'DUBAI · 12–14 OCTOBER 2026' }, showHero: { type: Boolean, default: true }, heroImageUrl: { type: String, default: '' }, heroKicker: { type: String, default: 'DUBAI · 12–14 OCTOBER 2026' }, heroTitle: { type: String, default: 'Event Agenda' }, heroDescription: { type: String, default: 'Three days of keynotes, panels and workshops shaping the future of global sport.' }, showBadge: { type: Boolean, default: true }, badgeLabel: { type: String, default: 'Slide display' }, badgeText: { type: String, default: '' }, showSlides: { type: Boolean, default: true }, slidesImageUrl: { type: String, default: '' }, showAnnouncements: { type: Boolean, default: true }, showFooter: { type: Boolean, default: true }, footerText: { type: String, default: '© 2026 World Sports Summit' }, footerStatusText: { type: String, default: 'Updated live · ● Connected' } }, { timestamps: true });
const Session = mongoose.model('Session', sessionSchema); const Announcement = mongoose.model('Announcement', announcementSchema); const Speaker = mongoose.model('Speaker', speakerSchema); const Slide = mongoose.model('Slide', slideSchema); const SlideConfig = mongoose.model('SlideConfig', slideConfigSchema);
slideConfigSchema.add({ heroMode: { type: String, enum: ['content','image'], default: 'content' } });
const mediaSchema = new mongoose.Schema({ name: { type: String, required: true }, url: { type: String, required: true }, mimeType: String, size: Number }, { timestamps: true });
mediaSchema.index({ createdAt: -1 });
const Media = mongoose.model('Media', mediaSchema);
const crud = (Model, path, event) => { app.get(`/api/${path}`, async (req,res)=>res.json(await Model.find().sort({createdAt:-1}))); app.post(`/api/${path}`, requireAdmin, async(req,res)=>{ const item=await Model.create(req.body); io.emit(event, item); res.status(201).json(item); }); app.put(`/api/${path}/:id`, requireAdmin, async(req,res)=>{ const item=await Model.findByIdAndUpdate(req.params.id,req.body,{new:true,runValidators:true}); io.emit(event, item); res.json(item); }); app.delete(`/api/${path}/:id`, requireAdmin, async(req,res)=>{ await Model.findByIdAndDelete(req.params.id); io.emit(`${event}:deleted`,{id:req.params.id}); res.status(204).end(); }); };
crud(Session,'sessions','session:updated'); crud(Speaker,'speakers','speaker:updated'); crud(Announcement,'announcements','announcement:updated');
app.get('/api/media', requireAdmin, async(req,res)=>{
  const q=String(req.query.q||'').trim();
  const hasPaging=req.query.page!==undefined||req.query.limit!==undefined||req.query.q!==undefined;
  const page=Math.max(1,Number(req.query.page)||1);
  const limit=Math.min(60,Math.max(1,Number(req.query.limit)||24));
  const filter=q?{name:{$regex:q.replace(/[.*+?^${}()|[\\]\\]/g,'\\$&'),$options:'i'}}:{};
  if(!hasPaging) return res.json(await Media.find(filter).sort({createdAt:-1}));
  const [items,total]=await Promise.all([
    Media.find(filter).sort({createdAt:-1}).skip((page-1)*limit).limit(limit),
    Media.countDocuments(filter)
  ]);
  res.json({items,total,page,limit});
});
app.post('/api/media', requireAdmin, async(req,res)=>{const imageUrl=String(req.body?.imageUrl||'');const name=String(req.body?.name||'media');const match=imageUrl.match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s);if(!match)return res.status(400).json({error:'Only PNG, JPG and SVG images are supported'});const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png';const folder=path.join(uploadRoot,'media');fs.mkdirSync(folder,{recursive:true});const fileName=`${Date.now()}-${name.replace(/[^a-z0-9._-]/gi,'_')}.${extension}`;const buffer=Buffer.from(match[2],'base64');fs.writeFileSync(path.join(folder,fileName),buffer);const item=await Media.create({name,url:`${req.protocol}://${req.get('host')}/uploads/media/${fileName}`,mimeType:`image/${extension}`,size:buffer.length});res.status(201).json(item);});
app.delete('/api/media/:id', requireAdmin, async(req,res)=>{const item=await Media.findByIdAndDelete(req.params.id);if(item?.url){const filePath=path.join(uploadRoot,'media',path.basename(new URL(item.url).pathname));if(fs.existsSync(filePath))fs.unlinkSync(filePath);}res.status(204).end();});
app.post('/api/media/binary', requireAdmin, express.raw({type:['image/png','image/jpeg','image/svg+xml','application/octet-stream'],limit:'400mb'}), async(req,res)=>{const buffer=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0);if(!buffer.length)return res.status(400).json({error:'Binary image body is required'});const mime=String(req.headers['content-type']||'image/png').split(';')[0];const extension=mime==='image/svg+xml'?'svg':mime==='image/jpeg'?'jpg':'png';const name=String(req.query?.name||'media').replace(/[^a-z0-9._-]/gi,'_');const folder=path.join(uploadRoot,'media');fs.mkdirSync(folder,{recursive:true});const fileName=`${Date.now()}-${name}.${extension}`;fs.writeFileSync(path.join(folder,fileName),buffer);const item=await Media.create({name:`${name}.${extension}`,url:`${req.protocol}://${req.get('host')}/uploads/media/${fileName}`,mimeType:mime,size:buffer.length});res.status(201).json(item);});
app.post('/api/announcements/:id/image', requireAdmin, async(req,res)=>{const imageUrl=String(req.body?.imageUrl||'');const field=['imageUrl','headerImageUrl','topImageUrl','backgroundImageUrl','speakerImageUrl'].includes(req.body?.field)?req.body.field:'imageUrl';const match=imageUrl.match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s);if(!match)return res.status(400).json({error:'A PNG, JPG or SVG image is required'});const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png';const folder=path.join(uploadRoot,'announcements');fs.mkdirSync(folder,{recursive:true});const fileName=`${Date.now()}-announcement-${field}.${extension}`;fs.writeFileSync(path.join(folder,fileName),Buffer.from(match[2],'base64'));const publicUrl=`${req.protocol}://${req.get('host')}/uploads/announcements/${fileName}`;const update=field==='speakerImageUrl'&&Number.isInteger(Number(req.body?.speakerIndex))?{[`speakers.${Number(req.body.speakerIndex)}.imageUrl`]:publicUrl}:{[field]:publicUrl};const item=await Announcement.findByIdAndUpdate(req.params.id,update,{new:true});if(!item)return res.status(404).json({error:'Announcement not found'});io.emit('announcement:updated',item);res.json(item);});
app.post('/api/announcements/:id/assets', requireAdmin, async(req,res)=>{const assets=Array.isArray(req.body?.assets)?req.body.assets:[];if(!assets.length||assets.length>20)return res.status(400).json({error:'Provide between 1 and 20 image assets'});const update={};const folder=path.join(uploadRoot,'announcements');fs.mkdirSync(folder,{recursive:true});for(const asset of assets){const imageUrl=String(asset?.imageUrl||'');const field=['imageUrl','headerImageUrl','topImageUrl','backgroundImageUrl'].includes(asset?.field)?asset.field:'speakerImageUrl';const match=imageUrl.match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s);if(!match)return res.status(400).json({error:'A PNG, JPG or SVG image is required'});const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png';const fileName=`${Date.now()}-${Math.random().toString(36).slice(2,8)}-announcement-${field}.${extension}`;fs.writeFileSync(path.join(folder,fileName),Buffer.from(match[2],'base64'));const publicUrl=`${req.protocol}://${req.get('host')}/uploads/announcements/${fileName}`;if(field==='speakerImageUrl'&&Number.isInteger(Number(asset?.speakerIndex)))update[`speakers.${Number(asset.speakerIndex)}.imageUrl`]=publicUrl;else update[field]=publicUrl;}const item=await Announcement.findByIdAndUpdate(req.params.id,{$set:update},{new:true,runValidators:true});if(!item)return res.status(404).json({error:'Announcement not found'});io.emit('announcement:updated',item);res.json(item);});
app.post('/api/announcements/:id/binary', requireAdmin, express.raw({type:['image/png','image/jpeg','image/svg+xml','application/octet-stream'],limit:'400mb'}), async(req,res)=>{
  const field=['imageUrl','headerImageUrl','topImageUrl','backgroundImageUrl','speakerImageUrl'].includes(req.query?.field)?req.query.field:'imageUrl';
  const buffer=Buffer.isBuffer(req.body)?req.body:Buffer.alloc(0);
  if(!buffer.length)return res.status(400).json({error:'Binary image body is required'});
  const mime=String(req.headers['content-type']||'image/png').split(';')[0];
  const extension=mime==='image/svg+xml'?'svg':mime==='image/jpeg'?'jpg':'png';
  const folder=path.join(uploadRoot,'announcements');
  fs.mkdirSync(folder,{recursive:true});
  const fileName=`${Date.now()}-announcement-${Math.random().toString(36).slice(2)}.${extension}`;
  fs.writeFileSync(path.join(folder,fileName),buffer);
  const publicUrl=`${req.protocol}://${req.get('host')}/uploads/announcements/${fileName}`;
  const speakerIndex=Number(req.query?.speakerIndex);
  const update=field==='speakerImageUrl'&&Number.isInteger(speakerIndex)?{[`speakers.${speakerIndex}.imageUrl`]:publicUrl}:{[field]:publicUrl};
  const item=await Announcement.findByIdAndUpdate(req.params.id,update,{new:true,runValidators:true});
  if(!item)return res.status(404).json({error:'Announcement not found'});
  io.emit('announcement:updated',item);
  res.json(item);
});
app.get('/api/slides', async(req,res)=>{const items=await Slide.find({day:Number(req.query.day)||1,orientation:req.query.orientation||'landscape',isPublished:true}).sort({createdAt:1});const forwardedHttps=req.secure||String(req.headers['x-forwarded-proto']||'').split(',')[0].trim()==='https';res.json(items.map(item=>{const value=item.toObject();if(forwardedHttps&&value.imageUrl?.startsWith('http://'))value.imageUrl=value.imageUrl.replace(/^http:/,'https:');return value;}));});
app.get('/api/slide-config/:day', async(req,res)=>res.json(await SlideConfig.findOneAndUpdate({day:Number(req.params.day)},{day:Number(req.params.day)},{upsert:true,new:true,setDefaultsOnInsert:true})));
app.put('/api/slide-config/:day/mode', requireAdmin, async(req,res)=>{const day=Number(req.params.day);const heroMode=req.body?.heroMode==='image'?'image':'content';const item=await SlideConfig.findOneAndUpdate({day},{day,heroMode},{upsert:true,new:true,runValidators:true,setDefaultsOnInsert:true});io.emit('slide:config-updated',item);res.json(item)});
app.put('/api/slide-config/:day', requireAdmin, async(req,res)=>{const day=Number(req.params.day);const current=await SlideConfig.findOne({day});const durationSeconds=Math.max(1,Math.min(3600,Number(req.body.durationSeconds ?? current?.durationSeconds)||8));const allowed=['headerMode','headerImageUrl','showTop','topImageUrl','topLogoUrl','topText','showHero','heroImageUrl','heroKicker','heroTitle','heroDescription','showBadge','badgeLabel','badgeText','showSlides','slidesImageUrl','showAnnouncements','showFooter','footerText','footerStatusText'];const update={day,durationSeconds};for(const key of allowed)if(Object.prototype.hasOwnProperty.call(req.body,key))update[key]=req.body[key];const item=await SlideConfig.findOneAndUpdate({day},update,{upsert:true,new:true,runValidators:true,setDefaultsOnInsert:true});io.emit('slide:config-updated',item);res.json(item)});
app.post('/api/slide-config/:day/image', requireAdmin, async(req,res)=>{const day=Number(req.params.day);const section=req.body?.section;const imageUrl=String(req.body?.imageUrl||'');if(!['header','top','logo','hero','slides'].includes(section)||!/^data:image\/(png|jpeg|jpg|svg\+xml);base64,/i.test(imageUrl))return res.status(400).json({error:'A PNG, JPG or SVG image is required'});const match=imageUrl.match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s);const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png';const folder=path.join(slideUploadRoot,`day-${day}`,'page');fs.mkdirSync(folder,{recursive:true});const fileName=`${Date.now()}-${section}.${extension}`;fs.writeFileSync(path.join(folder,fileName),Buffer.from(match[2],'base64'));const publicUrl=`${req.protocol}://${req.get('host')}/uploads/slides/day-${day}/page/${fileName}`;const field=section==='header'?'headerImageUrl':section==='top'?'topImageUrl':section==='logo'?'topLogoUrl':section==='hero'?'heroImageUrl':'slidesImageUrl';const item=await SlideConfig.findOneAndUpdate({day},{day,[field]:publicUrl},{upsert:true,new:true,setDefaultsOnInsert:true});io.emit('slide:config-updated',item);res.json(item)});
app.post('/api/slides', requireAdmin, async(req,res)=>{ const { imageUrl, day, orientation='landscape', title='', sortOrder=0 } = req.body || {}; if(!imageUrl || !String(imageUrl).startsWith('data:image/')) return res.status(400).json({error:'A valid image upload is required'}); const match=String(imageUrl).match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s); if(!match) return res.status(400).json({error:'Only PNG, JPG and SVG images are supported'}); const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png'; const safeName=String(title||`slide-${Date.now()}`).replace(/[^a-z0-9._-]/gi,'_').replace(/\.[^.]+$/,''); const folder=path.join(slideUploadRoot,`day-${Number(day)||1}`,orientation); fs.mkdirSync(folder,{recursive:true}); const fileName=`${Date.now()}-${safeName}.${extension}`; fs.writeFileSync(path.join(folder,fileName),Buffer.from(match[2],'base64')); const publicUrl=`${req.protocol}://${req.get('host')}/uploads/slides/day-${Number(day)||1}/${orientation}/${fileName}`; const item=await Slide.create({day:Number(day)||1,orientation,imageUrl:publicUrl,title,sortOrder,isPublished:true}); io.emit('slide:updated',item); res.status(201).json(item); });
app.delete('/api/slides/:id', requireAdmin, async(req,res)=>{ await Slide.findByIdAndDelete(req.params.id); io.emit('slide:deleted',{id:req.params.id}); res.status(204).end(); });
app.get('/api/sessions/live', async(req,res)=>res.json(await Session.find({isPublished:true,startTime:{$lte:new Date()},endTime:{$gte:new Date()}})));
app.get('/api/announcements/active', async(req,res)=>{const orientation=req.query.orientation;const filter={status:'published',scheduledAt:{$lte:new Date()},expiresAt:{$gte:new Date()}};if(['landscape','portrait'].includes(orientation))filter.$or=[{targetOrientation:orientation},{targetOrientation:'both'},{targetOrientation:{$exists:false}}];res.json(await Announcement.find(filter).sort({priority:1,createdAt:1}));});
app.post('/api/announcements/:id/publish', requireAdmin, async(req,res)=>{const item=await Announcement.findByIdAndUpdate(req.params.id,{status:'published',scheduledAt:new Date(),expiresAt:new Date(Date.now()+(req.body.durationSeconds||300)*1000)},{new:true});io.emit('announcement:published',item);res.json(item)});
app.post('/api/announcements/:id/schedule', requireAdmin, async(req,res)=>{const item=await Announcement.findByIdAndUpdate(req.params.id,{...req.body,status:'scheduled'},{new:true,runValidators:true});io.emit('announcement:scheduled',item);res.json(item)});
app.post('/api/announcements/:id/stop', requireAdmin, async(req,res)=>{const item=await Announcement.findByIdAndUpdate(req.params.id,{status:'stopped'},{new:true});io.emit('announcement:stopped',item);res.json(item)});
io.on('connection', async socket=>{ socket.emit('announcement:active', await Announcement.find({status:'published',scheduledAt:{$lte:new Date()},expiresAt:{$gte:new Date()}})); });
setInterval(async()=>{if(mongoose.connection.readyState!==1)return; const now=new Date(); const due=await Announcement.find({status:'scheduled',scheduledAt:{$lte:now},expiresAt:{$gt:now}}); for(const item of due){await Announcement.updateOne({_id:item._id,status:'scheduled'},{$set:{status:'published'}});io.emit('announcement:published',item)} const expired=await Announcement.find({status:'published',expiresAt:{$lte:now}}); for(const item of expired){await Announcement.updateOne({_id:item._id,status:'published'},{$set:{status:'expired'}});io.emit('announcement:expired',item)}},15000);
 const currentDir = path.dirname(fileURLToPath(import.meta.url));
 const buildIdFile = [currentDir, process.cwd(), '/home/site/wwwroot'].map(candidate => path.join(candidate, 'build-id.txt')).find(candidate => fs.existsSync(candidate));
 const buildId = buildIdFile ? fs.readFileSync(buildIdFile, 'utf8').trim() : 'unknown';
const frontendDistCandidates = [
  path.join(currentDir, 'public'),
  path.join(currentDir, '../public'),
  currentDir,
  process.cwd(),
  path.join(currentDir, 'dist'),
  path.join(currentDir, 'public', 'dist'),
  path.join(currentDir, 'frontend', 'dist'),
  '/home/site/wwwroot/dist',
  '/home/site/wwwroot/public/dist',
  '/home/site/wwwroot',
  '/home/site/wwwroot/public',
  '/home/site/public',
];
 const frontendDist = frontendDistCandidates.find(candidate => fs.existsSync(path.join(candidate, 'index.html')) && fs.existsSync(path.join(candidate, 'assets'))) || currentDir;
 console.log(`WSS frontend directory=${frontendDist} exists=${fs.existsSync(path.join(frontendDist, 'index.html'))}`);
 const assetRoots = [path.join(currentDir, 'assets'), path.join(currentDir, 'public', 'assets'), path.join(currentDir, 'dist', 'assets'), path.join(currentDir, 'public', 'dist', 'assets')];
 const assetProbe = assetRoots.map(root => ({root, exists: fs.existsSync(root)}));
 app.get('/api/health',(req,res)=>res.json({ok:true,service:'wss2026-api',timezone:'Asia/Dubai',buildId,frontendDist,assetProbe}));
 app.use('/assets', (req, res, next) => {
   const relativePath = decodeURIComponent(req.path).replace(/^\/+/, '');
   const candidates = [...assetRoots.map(root => path.join(root, relativePath)), path.join(currentDir, relativePath)];
   const match = candidates.find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
   if (match) return res.sendFile(match);
   next();
 });
 app.use(express.static(frontendDist));
app.get(/^(?!\/api(?:\/|$)).*/, (req, res) => res.sendFile(path.join(frontendDist, 'index.html')));
const migrateEmbeddedSlides = async () => { const embedded = await Slide.find({ imageUrl: /^data:image\// }); const publicBase=process.env.PUBLIC_API_URL||`http://localhost:${process.env.PORT||5000}`; for (const slide of embedded) { const match=String(slide.imageUrl).match(/^data:image\/(png|jpeg|jpg|svg\+xml);base64,(.+)$/s); if(!match) continue; const extension=match[1]==='svg+xml'?'svg':match[1]==='jpeg'||match[1]==='jpg'?'jpg':'png'; const folder=path.join(slideUploadRoot,`day-${slide.day}`,slide.orientation); fs.mkdirSync(folder,{recursive:true}); const fileName=`${slide._id}-${String(slide.title||'slide').replace(/[^a-z0-9._-]/gi,'_')}.${extension}`; fs.writeFileSync(path.join(folder,fileName),Buffer.from(match[2],'base64')); slide.imageUrl=`${publicBase}/uploads/slides/day-${slide.day}/${slide.orientation}/${fileName}`; await slide.save(); } if(embedded.length) console.log(`Migrated ${embedded.length} embedded slide image(s) to server storage`); };
announcementSchema.add({ name: { type: String, default: '' } });
const port=process.env.PORT||5000;
server.listen(port,'0.0.0.0',()=>console.log(`WSS API listening on 0.0.0.0:${port}`));

if(process.env.MONGODB_URI){
  mongoose.connect(process.env.MONGODB_URI,{
    dbName:process.env.MONGODB_DB_NAME||'wss2026',
    serverSelectionTimeoutMS:10000,
  }).then(async()=>{console.log('MongoDB connected'); await migrateEmbeddedSlides();}).catch(err=>console.error('MongoDB connection failed:',err.message));
}else{
  console.warn('MONGODB_URI is not set; API database operations are unavailable.');
}
