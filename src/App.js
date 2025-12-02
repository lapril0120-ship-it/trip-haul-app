
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously, 
  onAuthStateChanged,
  signInWithCustomToken 
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  addDoc, 
  onSnapshot, 
  doc, 
  updateDoc, 
  deleteDoc, 
  serverTimestamp, 
  query,
  writeBatch,
  where,
  getDocs,
  orderBy
} from 'firebase/firestore';
import { 
  Plus, 
  Trash2, 
  MapPin, 
  Tag, 
  ShoppingBag, 
  Filter,
  Image as ImageIcon,
  Loader2,
  Check,
  X,
  ScanText,
  Scissors,
  Move,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Save,
  ThumbsUp,
  Map as MapIcon,
  ExternalLink,
  Printer,
  User,
  Download,
  Upload,
  Database,
  Settings,
  ArrowUp,
  ArrowDown,
  Crop,
  FileImage,
  Square,
  CheckSquare,
  AlertTriangle,
  FileJson
} from 'lucide-react';

// --- Firebase Configuration ---
// 請將下方這一行取代為您的 Firebase Config
const firebaseConfig = {
    apiKey: "AIzaSyB4aYqCoYpN43JdzY3S_rQJoKPORZZN_-Y",
    authDomain: "triphaul-125bb.firebaseapp.com",
    projectId: "triphaul-125bb",
    storageBucket: "triphaul-125bb.firebasestorage.app",
    messagingSenderId: "433583887640",
    appId: "1:433583887640:web:064bbfabc004ada1173a6d"
  };
  

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';

// --- Constants ---
const DEFAULT_STORES = [
  { id: 'supermarket', name: '超市', color: 'bg-green-100 text-green-800' },
  { id: '7-11', name: '7-Eleven', color: 'bg-orange-100 text-orange-800' },
  { id: 'familymart', name: '全家', color: 'bg-blue-100 text-blue-800' },
  { id: 'lawson', name: 'Lawson', color: 'bg-blue-50 text-blue-600' },
  { id: 'drugstore', name: '藥妝店', color: 'bg-pink-100 text-pink-800' },
  { id: 'donki', name: '唐吉訶德', color: 'bg-yellow-100 text-yellow-800' },
];
const DEFAULT_CATS = ['飲料', '餅乾零食', '冰品', '泡麵', '美妝', '藥品', '紀念品'];
const DEFAULT_AUTHORS = ['媽媽', '爸爸', '恩馨', '頌憫'];

// --- Helper: Image Compression ---
const compressImage = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800; 
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
};

// --- Helper: Load Tesseract ---
const loadTesseract = () => {
  return new Promise((resolve, reject) => {
    if (window.Tesseract) {
      resolve(window.Tesseract);
      return;
    }
    const script = document.createElement('script');
    script.src = '[https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js](https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js)';
    script.onload = () => resolve(window.Tesseract);
    script.onerror = reject;
    document.head.appendChild(script);
  });
};

// --- Helper: Batch Update ---
const updateRelatedItems = async (fieldName, oldValue, newValue) => {
    if (!oldValue || !newValue || oldValue === newValue) return;
    try {
        const q = query(
            collection(db, 'artifacts', appId, 'public', 'data', 'shopping_items'), 
            where(fieldName, '==', oldValue)
        );
        const snapshot = await getDocs(q);
        if (snapshot.empty) return;
        
        const chunks = [];
        const docs = snapshot.docs;
        for (let i = 0; i < docs.length; i += 400) {
            chunks.push(docs.slice(i, i + 400));
        }

        for (const chunk of chunks) {
            const batch = writeBatch(db);
            chunk.forEach(doc => {
                batch.update(doc.ref, { [fieldName]: newValue });
            });
            await batch.commit();
        }
    } catch(e) { console.error("Batch update error", e); }
};

// --- Component: Toast ---
const Toast = ({ message, type, onClose }) => {
    useEffect(() => {
        const timer = setTimeout(onClose, 3000);
        return () => clearTimeout(timer);
    }, [onClose]);
    const bg = type === 'error' ? 'bg-red-600' : (type === 'success' ? 'bg-green-600' : 'bg-gray-800');
    return (
        <div className={`fixed top-4 left-1/2 transform -translate-x-1/2 ${bg} text-white px-6 py-3 rounded-full shadow-2xl z-[100] flex items-center gap-2 animate-in slide-in-from-top-2`}>
            {type === 'success' && <Check size={20}/>}
            {type === 'error' && <AlertTriangle size={20}/>}
            <span className="font-medium">{message}</span>
        </div>
    );
};

// --- Component: Gesture Cropper ---
const GestureCropper = ({ imageSrc, onCancel, onComplete, mode = 'crop' }) => {
  const imgRef = useRef(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [box, setBox] = useState({ w: 300, h: 300 }); 
  const [isResizingBox, setIsResizingBox] = useState(false);
  const lastTouchRef = useRef(null);
  const startBoxRef = useRef(null);

  const handleTouchStart = (e) => {
    if (e.touches.length === 1) {
        lastTouchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, mode: 'pan' };
    } else if (e.touches.length === 2) {
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        lastTouchRef.current = { dist, mode: 'zoom', startScale: transform.scale };
    }
  };

  const handleTouchMove = (e) => {
    e.preventDefault();
    if (!lastTouchRef.current) return;
    if (e.touches.length === 1 && lastTouchRef.current.mode === 'pan' && !isResizingBox) {
        const dx = e.touches[0].clientX - lastTouchRef.current.x;
        const dy = e.touches[0].clientY - lastTouchRef.current.y;
        setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
        lastTouchRef.current = { ...lastTouchRef.current, x: e.touches[0].clientX, y: e.touches[0].clientY };
    } else if (e.touches.length === 2 && lastTouchRef.current.mode === 'zoom') {
        const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        const scaleFactor = dist / lastTouchRef.current.dist;
        setTransform(prev => ({ ...prev, scale: Math.min(Math.max(0.1, lastTouchRef.current.startScale * scaleFactor), 5) }));
    }
  };

  const handleTouchEnd = () => lastTouchRef.current = null;
  const handleMouseDown = (e) => lastTouchRef.current = { x: e.clientX, y: e.clientY, mode: 'pan' };
  const handleMouseMove = (e) => {
      if (!lastTouchRef.current || lastTouchRef.current.mode !== 'pan' || isResizingBox) return;
      const dx = e.clientX - lastTouchRef.current.x;
      const dy = e.clientY - lastTouchRef.current.y;
      setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
      lastTouchRef.current = { ...lastTouchRef.current, x: e.clientX, y: e.clientY };
  };
  const handleMouseUp = () => lastTouchRef.current = null;
  const handleWheel = (e) => setTransform(prev => ({ ...prev, scale: Math.min(Math.max(0.1, prev.scale - e.deltaY * 0.001), 5) }));

  const handleResizeStart = (e) => {
      e.stopPropagation();
      setIsResizingBox(true);
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      startBoxRef.current = { w: box.w, h: box.h, x: cx, y: cy };
  };
  
  const handleResizeMove = (e) => {
      if (!isResizingBox) return;
      e.stopPropagation();
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      setBox({ w: Math.max(50, startBoxRef.current.w + cx - startBoxRef.current.x), h: Math.max(50, startBoxRef.current.h + cy - startBoxRef.current.y) });
  };
  
  const handleResizeEnd = () => setIsResizingBox(false);

  const processImage = () => {
    if (!imgRef.current) return;
    const canvas = document.createElement('canvas');
    const MAX_DIM = 800;
    let width = box.w;
    let height = box.h;
    const captureScale = 2; 
    let finalWidth = width * captureScale;
    let finalHeight = height * captureScale;

    if (finalWidth > MAX_DIM || finalHeight > MAX_DIM) {
        const ratio = finalWidth / finalHeight;
        if (finalWidth > finalHeight) {
            finalWidth = MAX_DIM;
            finalHeight = MAX_DIM / ratio;
        } else {
            finalHeight = MAX_DIM;
            finalWidth = MAX_DIM * ratio;
        }
    }

    canvas.width = finalWidth;
    canvas.height = finalHeight;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    
    const drawScaleX = finalWidth / box.w;
    const drawScaleY = finalHeight / box.h;

    ctx.translate(canvas.width/2, canvas.height/2);
    ctx.translate(transform.x * drawScaleX, transform.y * drawScaleY);
    ctx.scale(transform.scale * drawScaleX, transform.scale * drawScaleY);
    ctx.drawImage(imgRef.current, -imgRef.current.naturalWidth/2, -imgRef.current.naturalHeight/2);
    
    const blobUrl = canvas.toDataURL('image/jpeg', 0.6);
    onComplete(blobUrl, mode === 'ocr');
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black bg-opacity-95 flex flex-col touch-none"
      onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown} onMouseMove={handleMouseMove} onMouseUp={handleMouseUp} onWheel={handleWheel}
    >
      <div className="flex justify-between items-center p-4 text-white bg-gray-900 z-10">
        <h3 className="font-bold">{mode === 'ocr' ? '框選文字範圍' : '裁切圖片'}</h3>
        <button onClick={onCancel}><X className="w-6 h-6" /></button>
      </div>
      <div className="flex-1 relative flex items-center justify-center overflow-hidden bg-gray-800">
         <div className="absolute origin-center will-change-transform" style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}>
            <img ref={imgRef} src={imageSrc} alt="source" className="max-w-none pointer-events-none" draggable={false} />
         </div>
         <div className="relative border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.6)] pointer-events-none" style={{ width: box.w, height: box.h }}>
             <div className="absolute inset-0 opacity-30 grid grid-cols-3 grid-rows-3">
                 {[...Array(9)].map((_,i)=><div key={i} className="border-r border-b border-white last:border-0"></div>)}
             </div>
             <div className="absolute -bottom-6 -right-6 w-12 h-12 flex items-center justify-center pointer-events-auto"
                onTouchStart={handleResizeStart} onTouchMove={handleResizeMove} onTouchEnd={handleResizeEnd} onMouseDown={handleResizeStart}>
                 <div className="w-6 h-6 bg-red-500 rounded-full border-2 border-white shadow-lg flex items-center justify-center"><Move className="w-3 h-3 text-white" /></div>
             </div>
         </div>
         <div className="absolute top-4 bg-black/60 text-white text-xs px-3 py-1 rounded-full pointer-events-none">{mode === 'ocr' ? '框選文字後點擊下方按鈕' : '雙指縮放，拖曳紅點裁切'}</div>
      </div>
      <div className="p-4 bg-gray-900 z-10 pb-8">
         <button onClick={processImage} className="w-full py-3 bg-red-600 text-white font-bold rounded-lg flex justify-center items-center gap-2 active:scale-95 transition-transform">
           {mode === 'ocr' ? <><ScanText className="w-5 h-5"/> 擷取文字</> : <><Check className="w-5 h-5"/> 完成裁切</>}
         </button>
      </div>
    </div>
  );
};

// --- Component: Settings Modal ---
const SettingsModal = ({ onClose, categories, stores, authors, showToast }) => {
  const [activeTab, setActiveTab] = useState('stores');
  const [newValue, setNewValue] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [loading, setLoading] = useState(false);

  const getCollectionName = (tab) => {
      if (tab === 'stores') return 'shopping_stores';
      if (tab === 'cats') return 'shopping_categories';
      if (tab === 'authors') return 'shopping_authors';
      return '';
  };

  const handleAdd = async () => {
      if (!newValue.trim()) return;
      const col = getCollectionName(activeTab);
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', col), {
          name: newValue.trim(), order: 0, createdAt: serverTimestamp()
      });
      showToast(`${newValue} 已新增`, 'success');
      setNewValue('');
  };

  const handleDelete = async (id, name) => {
      if(!window.confirm(`確定刪除 "${name}" 嗎？`)) return;
      setLoading(true);
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', getCollectionName(activeTab), id));
      showToast(`${name} 已刪除`, 'success');
      setLoading(false);
  };

  const handleUpdate = async (id, oldVal, newVal) => {
      if (oldVal === newVal) return setEditingId(null);
      setLoading(true);
      try {
          const col = getCollectionName(activeTab);
          if (id === oldVal) {
             await addDoc(collection(db, 'artifacts', appId, 'public', 'data', col), { name: newVal, createdAt: serverTimestamp() });
          } else {
             await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', col, id), { name: newVal });
          }
          const field = activeTab === 'stores' ? 'store' : (activeTab === 'cats' ? 'category' : 'author');
          await updateRelatedItems(field, oldVal, newVal);
          showToast(`已更新並同步 ${newVal}`, 'success');
      } catch(e) { showToast('更新失敗', 'error'); }
      setLoading(false);
      setEditingId(null);
  };

  const handleReorder = async (item, direction, allItems) => {
      if (activeTab === 'authors') return;
      const idx = allItems.findIndex(i => i.id === item.id);
      if ((direction === -1 && idx === 0) || (direction === 1 && idx === allItems.length - 1)) return;
      const otherItem = allItems[idx + direction];
      const batch = writeBatch(db);
      const col = getCollectionName(activeTab);
      
      const currentOrder = item.order !== undefined ? item.order : idx;
      const swapOrder = otherItem.order !== undefined ? otherItem.order : (idx + direction);
      
      batch.update(doc(db, 'artifacts', appId, 'public', 'data', col, item.id), { order: swapOrder });
      batch.update(doc(db, 'artifacts', appId, 'public', 'data', col, otherItem.id), { order: currentOrder });
      await batch.commit();
  };

  const renderList = (data) => (
    <div className="space-y-2 max-h-[50vh] overflow-y-auto pb-4">
        {data.map((item, idx) => {
            const isEditing = editingId === item.id;
            const display = item.name; 
            return (
                <div key={item.id || idx} className="flex items-center justify-between bg-gray-50 p-3 rounded-lg border border-gray-100">
                    {isEditing ? (
                        <div className="flex gap-2 w-full">
                            <input className="flex-1 border rounded px-2" value={editValue} onChange={e => setEditValue(e.target.value)} autoFocus />
                            <button onClick={() => handleUpdate(item.id, item.name, editValue)} disabled={loading} className="bg-green-500 text-white p-1 rounded"><Check size={16}/></button>
                            <button onClick={() => setEditingId(null)} className="bg-gray-300 text-white p-1 rounded"><X size={16}/></button>
                        </div>
                    ) : (
                        <>
                            <span className="font-medium text-gray-700">{display}</span>
                            <div className="flex gap-1">
                                {activeTab !== 'authors' && (
                                    <>
                                        <button onClick={()=>handleReorder(item, -1, data)} className="p-1 text-gray-400"><ArrowUp size={16}/></button>
                                        <button onClick={()=>handleReorder(item, 1, data)} className="p-1 text-gray-400"><ArrowDown size={16}/></button>
                                    </>
                                )}
                                <button onClick={() => { setEditingId(item.id); setEditValue(display); }} className="p-1 text-blue-500 bg-blue-50 rounded"><Pencil size={16}/></button>
                                {item.id !== item.name && <button onClick={() => handleDelete(item.id, item.name)} className="p-1 text-red-500 bg-red-50 rounded"><Trash2 size={16}/></button>}
                            </div>
                        </>
                    )}
                </div>
            );
        })}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-md rounded-xl shadow-2xl flex flex-col h-[80vh] animate-in zoom-in-95">
            <div className="p-4 border-b flex justify-between items-center">
                <h2 className="font-bold text-lg flex gap-2"><Settings className="w-5 h-5"/> 設定</h2>
                <button onClick={onClose}><X className="w-6 h-6 text-gray-500"/></button>
            </div>
            <div className="flex border-b">
                {['stores', 'cats', 'authors'].map(t => (
                    <button key={t} onClick={() => setActiveTab(t)} className={`flex-1 py-3 border-b-2 text-sm font-bold ${activeTab===t?'border-red-600 text-red-600':'border-transparent text-gray-500'}`}>
                        {t==='stores'?'商店':t==='cats'?'分類':'新增者'}
                    </button>
                ))}
            </div>
            <div className="p-4 flex-1 flex flex-col">
                <div className="flex gap-2 mb-4">
                    <input type="text" placeholder={`新增${activeTab==='stores'?'商店':activeTab==='cats'?'分類':'人員'}`} className="flex-1 border rounded-lg px-3 py-2" value={newValue} onChange={e=>setNewValue(e.target.value)}/>
                    <button onClick={handleAdd} className="bg-red-600 text-white px-4 rounded-lg font-bold">新增</button>
                </div>
                {activeTab === 'stores' && renderList(stores.filter(s=>s.name!=='其他'))}
                {activeTab === 'cats' && renderList(categories)}
                {activeTab === 'authors' && renderList(authors)}
            </div>
        </div>
    </div>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]); 
  const [stores, setStores] = useState([]); 
  const [dbAuthors, setDbAuthors] = useState([]); 
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null); 
  
  const [showForm, setShowForm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [detailItem, setDetailItem] = useState(null);
  const [editingItem, setEditingItem] = useState(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  
  // V23-Style Import Modal (Restored)
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  
  const [showBackupMenu, setShowBackupMenu] = useState(false);
  const [pdfMode, setPdfMode] = useState(false); 
  const [pdfSelectedIds, setPdfSelectedIds] = useState(new Set());
  
  const [activeImgSlot, setActiveImgSlot] = useState(null);
  const [rawImage, setRawImage] = useState(null); 
  const [currentProcessingImage, setCurrentProcessingImage] = useState(null);
  const [cropMode, setCropMode] = useState(null);
  const [isOcrLoading, setIsOcrLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  
  const fileInputRef = useRef(null);
  const importInputRef = useRef(null);
  const [filterStore, setFilterStore] = useState('all');
  const [filterCategory, setFilterCategory] = useState('all');

  const [formData, setFormData] = useState({
    name: '', description: '', address: '', author: '媽媽', isWorthBuying: false,
    store: '超市', customStore: '', 
    category: '飲料', customCategory: '',
    customAuthor: '',
    images: [null, null, null],
  });

  const showToast = (message, type = 'info') => setToast({ message, type });

  const availableAuthors = useMemo(() => {
      const dbNames = dbAuthors.map(a => a.name);
      const itemAuthors = items.map(i => i.author).filter(a => a && a.trim() !== '');
      const merged = Array.from(new Set([...DEFAULT_AUTHORS, ...dbNames, ...itemAuthors]));
      return merged.map(name => {
          const dbRec = dbAuthors.find(d => d.name === name);
          return { id: dbRec ? dbRec.id : name, name: name };
      });
  }, [dbAuthors, items]);

  useEffect(() => {
    const initAuth = async () => {
      if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
        await signInWithCustomToken(auth, __initial_auth_token);
      } else {
        await signInAnonymously(auth);
      }
    };
    initAuth();
    return onAuthStateChanged(auth, setUser);
  }, []);

  const seedDefaults = async () => {
      const catSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_categories'));
      if (catSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_CATS.forEach((name, idx) => {
              const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_categories'));
              batch.set(ref, { name, order: idx });
          });
          await batch.commit();
      }
      const storeSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_stores'));
      if (storeSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_STORES.forEach((s, idx) => {
              const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_stores'));
              batch.set(ref, { name: s.name, color: s.color, order: idx });
          });
          await batch.commit();
      }
      const authorSnap = await getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_authors'));
      if (authorSnap.empty) {
          const batch = writeBatch(db);
          DEFAULT_AUTHORS.forEach((name) => {
              const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_authors'));
              batch.set(ref, { name, createdAt: serverTimestamp() });
          });
          await batch.commit();
      }
  };

  useEffect(() => {
    if (!user) return;
    seedDefaults();

    const unsubItems = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_items')), (s) => {
      const list = s.docs.map(d => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setItems(list);
      setLoading(false);
    });

    const unsubCats = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_categories'), orderBy('order')), (s) => {
      setCategories(s.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubStores = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_stores'), orderBy('order')), (s) => {
      setStores(s.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const unsubAuthors = onSnapshot(query(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_authors')), (s) => {
        setDbAuthors(s.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => { unsubItems(); unsubCats(); unsubStores(); unsubAuthors(); };
  }, [user]);

  // --- Handlers ---

  const openAddForm = () => {
    setEditingItem(null);
    setFormData({
      name: '', description: '', address: '', author: availableAuthors[0]?.name || '媽媽', isWorthBuying: false,
      store: stores[0]?.name || '', customStore: '',
      category: categories[0]?.name || '', customCategory: '',
      customAuthor: '',
      images: [null, null, null], 
    });
    setShowForm(true);
  };

  const openEditForm = (item) => {
    const paddedImages = [...(item.images || []), null, null, null].slice(0, 3);
    const storeExists = stores.some(s => s.name === item.store);
    const catExists = categories.some(c => c.name === item.category);
    const authorExists = availableAuthors.some(a => a.name === item.author);
    
    setFormData({
      name: item.name,
      description: item.description || '',
      address: item.address || '',
      isWorthBuying: item.isWorthBuying || false,
      
      author: authorExists ? item.author : 'custom',
      customAuthor: !authorExists ? item.author : '',

      store: storeExists ? item.store : (item.store === '其他' ? '其他' : 'custom'),
      customStore: (!storeExists && item.store !== '其他') ? item.store : '',
      
      category: catExists ? item.category : 'custom',
      customCategory: !catExists ? item.category : '',
      
      images: paddedImages
    });
    setEditingItem(item);
    setShowForm(true);
  };

  const handleFileSelect = async (e, slotIndex) => {
    const file = e.target.files[0];
    if (file) {
      setActiveImgSlot(slotIndex);
      try {
          const compressed = await compressImage(file);
          setRawImage(compressed);
          setCurrentProcessingImage(compressed);
          const newImages = [...formData.images];
          newImages[slotIndex] = compressed;
          setFormData(prev => ({ ...prev, images: newImages }));
      } catch(e) { showToast("圖片處理失敗", 'error'); }
      e.target.value = '';
    }
  };

  const handleProcessComplete = async (result, isText) => {
      setCropMode(null);
      if (isText) {
          setIsOcrLoading(true);
          try {
              const Tesseract = await loadTesseract();
              const ocrResult = await Tesseract.recognize(result, 'chi_tra+eng+jpn');
              const text = ocrResult.data.text.trim().replace(/\n\s*\n/g, '\n');
              if (text) {
                  setFormData(prev => ({ ...prev, description: prev.description ? prev.description + '\n' + text : text }));
              } else {
                  showToast("未偵測到文字", 'error');
              }
          } catch(e) { showToast("辨識錯誤", 'error'); }
          setIsOcrLoading(false);
      } else {
          const newImages = [...formData.images];
          newImages[activeImgSlot] = result;
          setFormData(prev => ({ ...prev, images: newImages }));
      }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;
    setIsSubmitting(true);

    try {
      let finalCategory = formData.category;
      if (formData.category === 'custom') {
          finalCategory = formData.customCategory.trim() || '未分類';
          if (!categories.some(c=>c.name===finalCategory)) {
              await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_categories'), {
                  name: finalCategory, order: 999
              });
          }
      }

      let finalStore = formData.store;
      if (formData.store === 'custom') {
          finalStore = formData.customStore.trim() || '其他';
          if (finalStore !== '其他' && !stores.some(s=>s.name===finalStore)) {
              await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_stores'), {
                  name: finalStore, order: 999
              });
          }
      }

      let finalAuthor = formData.author;
      if (formData.author === 'custom') {
          finalAuthor = formData.customAuthor.trim() || '匿名';
          if (!dbAuthors.some(a=>a.name === finalAuthor)) {
              await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_authors'), {
                  name: finalAuthor, createdAt: serverTimestamp()
              });
          }
      }

      const payload = {
        name: formData.name,
        description: formData.description,
        address: formData.address,
        isWorthBuying: formData.isWorthBuying,
        store: finalStore,
        category: finalCategory,
        author: finalAuthor,
        images: formData.images.filter(i => i),
        updatedAt: serverTimestamp()
      };

      let newItem = null;
      if (editingItem) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'shopping_items', editingItem.id), payload);
        newItem = { ...editingItem, ...payload };
        showToast("修改成功！", 'success');
      } else {
        payload.createdAt = serverTimestamp();
        payload.isPurchased = false;
        payload.userId = user.uid;
        const ref = await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_items'), payload);
        newItem = { id: ref.id, ...payload };
        showToast("新增成功！", 'success');
      }
      
      setShowForm(false);
      setDetailItem(newItem); 

    } catch (e) { showToast("儲存失敗", 'error'); console.error(e); }
    setIsSubmitting(false);
  };

  const handleDelete = async (id) => {
    if (!window.confirm('確定刪除這個項目嗎？')) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'shopping_items', id));
    showToast("已刪除", 'success');
    if (detailItem?.id === id) setDetailItem(null);
  };

  // --- V23 IMPORT LOGIC (RESTORED) ---
  const handleImportFileSelect = (e) => {
      const file = e.target.files[0];
      if (file) setSelectedFile(file);
  };

  const handleStartImport = () => {
      if (!selectedFile) return;
      setIsImporting(true);
      const reader = new FileReader();
      reader.onload = async (event) => {
          try {
              let data = JSON.parse(event.target.result);
              if (Array.isArray(data)) data = { items: data };

              const batch = writeBatch(db);
              let opCount = 0;
              
              if (data.items) data.items.forEach(item => {
                  const { id, createdAt, updatedAt, ...rest } = item;
                  const ref = doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_items'));
                  batch.set(ref, { ...rest, createdAt: serverTimestamp() });
                  opCount++;
              });
              
              if (data.categories) data.categories.forEach(c => {
                  if (!categories.some(exist => exist.name === c.name)) {
                      batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_categories')), { name: c.name, order: c.order || 999 });
                  }
              });
              
              if (data.stores) data.stores.forEach(s => {
                  if (!stores.some(exist => exist.name === s.name)) {
                      batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_stores')), { name: s.name, order: s.order || 999 });
                  }
              });

              if (data.authors) data.authors.forEach(a => {
                  if (!dbAuthors.some(exist => exist.name === a.name)) {
                      batch.set(doc(collection(db, 'artifacts', appId, 'public', 'data', 'shopping_authors')), { name: a.name, createdAt: serverTimestamp() });
                  }
              });

              if (opCount > 0) await batch.commit();
              showToast(`匯入成功！還原 ${opCount} 筆資料`, 'success');
              setShowImportModal(false);
              setSelectedFile(null);
          } catch(err) {
              console.error(err);
              showToast("匯入失敗：檔案格式錯誤", 'error');
          } finally {
              setIsImporting(false);
          }
      };
      reader.readAsText(selectedFile);
  };

  // --- PDF & Export ---
  const togglePdfMode = () => {
      setPdfMode(!pdfMode);
      setPdfSelectedIds(new Set()); 
  };

  const handlePdfItemClick = (id) => {
      const newSet = new Set(pdfSelectedIds);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      setPdfSelectedIds(newSet);
  };

  const handlePrintSelected = () => {
      if (pdfSelectedIds.size === 0) {
          showToast("請先勾選商品", 'error');
          return;
      }
      const selectedItems = items.filter(i => pdfSelectedIds.has(i.id));
      const htmlContent = selectedItems.map(item => `
          <div class="card">
              ${item.images[0] ? `<img src="${item.images[0]}" class="img" />` : ''}
              <div class="info">
                  <h3>${item.name}</h3>
                  <div class="tags">
                      <span>${item.store}</span>
                      <span>${item.category}</span>
                      ${item.author ? `<span>${item.author}</span>` : ''}
                  </div>
                  ${item.address ? `<p>📍 ${item.address}</p>` : ''}
                  <p>${item.description || ''}</p>
              </div>
          </div>
      `).join('');

      const win = window.open('', '', 'height=800,width=800');
      win.document.write(`<html><head><title>購物清單</title><style>body{font-family:sans-serif;padding:20px}.card{border:1px solid #ddd;padding:10px;margin-bottom:15px;display:flex;gap:15px;page-break-inside:avoid}.img{width:120px;height:120px;object-fit:contain;background:#f9f9f9}.info{flex:1}.tags span{display:inline-block;background:#eee;padding:2px 8px;border-radius:4px;font-size:12px;margin-right:5px;margin-bottom:5px}h3{margin:0 0 5px 0}p{margin:5px 0;font-size:14px;color:#555;white-space:pre-wrap}</style></head><body><h1>日本必買清單 (${selectedItems.length}項)</h1>${htmlContent}<script>window.print();</script></body></html>`);
      win.document.close();
      setPdfMode(false);
  };

  const handleExportData = async () => {
    const backupData = { items, categories, stores, authors: dbAuthors, timestamp: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Japan_Shopping_Backup_${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowBackupMenu(false);
  };

  const filteredItems = items.filter(i => 
      (filterStore === 'all' || i.store === filterStore) && 
      (filterCategory === 'all' || i.category === filterCategory)
  );

  const getStoreStyle = (name) => {
      const s = stores.find(st => st.name === name);
      return s ? (s.color || 'bg-gray-100 text-gray-800') : 'bg-gray-100 text-gray-800';
  };

  if (loading) return <div className="h-screen flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-red-500" /></div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 pb-20 font-sans print:bg-white">
      
      <style>{`@media print { .no-print { display: none !important; } body { background: white; } }`}</style>

      {/* --- Toast --- */}
      {toast && <Toast message={toast.message} type={toast.type} onClose={()=>setToast(null)} />}

      {/* --- Import Modal (V23 Style Restored) --- */}
      {showImportModal && (
          <div className="fixed inset-0 z-[80] bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-xl shadow-xl w-full max-w-sm p-6 animate-in zoom-in-95">
                  <h3 className="font-bold text-lg mb-4 flex items-center gap-2"><Upload className="w-5 h-5"/> 匯入備份</h3>
                  <div className="space-y-4">
                      <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:bg-gray-50" onClick={()=>document.getElementById('file-upload').click()}>
                          <FileJson className="w-10 h-10 mx-auto text-gray-400 mb-2"/>
                          <p className="text-sm text-gray-600">{selectedFile ? selectedFile.name : '點擊選擇 .json 檔案'}</p>
                          <input id="file-upload" type="file" accept=".json" className="hidden" onChange={handleImportFileSelect}/>
                      </div>
                      <div className="flex gap-2">
                          <button onClick={()=>{setShowImportModal(false); setSelectedFile(null);}} className="flex-1 py-2 bg-gray-100 rounded-lg text-gray-600">取消</button>
                          <button onClick={handleStartImport} disabled={!selectedFile || isImporting} className="flex-1 py-2 bg-green-600 text-white rounded-lg font-bold flex justify-center items-center gap-2 disabled:opacity-50">
                              {isImporting ? <Loader2 className="animate-spin w-4 h-4"/> : '開始還原'}
                          </button>
                      </div>
                  </div>
              </div>
          </div>
      )}

      {/* --- Modals --- */}
      {showSettings && <SettingsModal onClose={()=>setShowSettings(false)} categories={categories} stores={stores} authors={availableAuthors} showToast={showToast} />}
      
      {cropMode && currentProcessingImage && (
          <GestureCropper 
             mode={cropMode}
             imageSrc={currentProcessingImage}
             onCancel={() => setCropMode(null)}
             onComplete={handleProcessComplete}
          />
      )}

      {/* --- PDF Selection Float --- */}
      {pdfMode && (
          <div className="fixed bottom-24 right-4 z-50 flex flex-col gap-2">
              <div className="bg-black/80 text-white px-4 py-2 rounded-full text-sm shadow-lg mb-2">已選取 {pdfSelectedIds.size} 項</div>
              <button onClick={handlePrintSelected} className="bg-red-600 text-white p-4 rounded-full shadow-xl font-bold flex items-center gap-2"><Printer /> 產生 PDF</button>
              <button onClick={togglePdfMode} className="bg-gray-600 text-white p-3 rounded-full shadow-lg self-end"><X /></button>
          </div>
      )}

      {/* --- Detail View --- */}
      {detailItem && (
        <div className="fixed inset-0 z-40 bg-white flex flex-col no-print animate-in slide-in-from-bottom-5">
           <div className="p-4 border-b flex justify-between items-center bg-white sticky top-0 z-10">
              <button onClick={() => setDetailItem(null)} className="p-2 hover:bg-gray-100 rounded-full"><ChevronLeft /></button>
              <h2 className="font-bold text-lg truncate flex-1 text-center">{detailItem.name}</h2>
              <button onClick={() => openEditForm(detailItem)} className="p-2 text-blue-600"><Pencil /></button>
           </div>
           <div className="flex-1 overflow-y-auto pb-20">
              {detailItem.images.length > 0 ? (
                  <div className="relative h-[40vh] bg-black">
                      <img src={detailItem.images[currentImageIndex]} className="w-full h-full object-contain" alt="detail" />
                      {detailItem.images.length > 1 && (
                          <div className="absolute bottom-4 left-0 right-0 flex justify-center gap-2">
                              {detailItem.images.map((_, i) => (
                                  <div key={i} className={`w-2 h-2 rounded-full ${i===currentImageIndex ? 'bg-white':'bg-white/50'}`} />
                              ))}
                          </div>
                      )}
                      {detailItem.images.length > 1 && (
                          <>
                            <button onClick={()=>setCurrentImageIndex(prev=>prev===0?detailItem.images.length-1:prev-1)} className="absolute left-2 top-1/2 -translate-y-1/2 text-white p-2 bg-black/20 rounded-full"><ChevronLeft/></button>
                            <button onClick={()=>setCurrentImageIndex(prev=>(prev+1)%detailItem.images.length)} className="absolute right-2 top-1/2 -translate-y-1/2 text-white p-2 bg-black/20 rounded-full"><ChevronRight/></button>
                          </>
                      )}
                  </div>
              ) : <div className="h-40 bg-gray-100 flex items-center justify-center text-gray-400"><ImageIcon size={48}/></div>}
              
              <div className="p-5 space-y-6">
                  <div className="flex justify-between items-start">
                      <div>
                          <h1 className="text-2xl font-bold mb-2">{detailItem.name}</h1>
                          <div className="flex items-center gap-2 text-blue-600 font-bold">
                              <ThumbsUp className={`w-5 h-5 ${detailItem.isWorthBuying ? 'fill-blue-600' : 'text-gray-300 fill-none'}`} />
                              {detailItem.isWorthBuying ? '值得購買' : <span className="text-gray-400 font-normal">未標記</span>}
                          </div>
                      </div>
                      <label className="flex items-center cursor-pointer bg-gray-100 px-4 py-2 rounded-full gap-2">
                          <input type="checkbox" checked={detailItem.isPurchased} onChange={async()=>{
                              const newVal = !detailItem.isPurchased;
                              await updateDoc(doc(db,'artifacts',appId,'public','data','shopping_items',detailItem.id), {isPurchased: newVal});
                              setDetailItem(prev=>({...prev, isPurchased: newVal}));
                          }} className="w-5 h-5 accent-green-600"/>
                          <span className={detailItem.isPurchased?'text-green-700 font-bold':'text-gray-500'}>{detailItem.isPurchased?'已購買':'未購買'}</span>
                      </label>
                  </div>

                  <div className="flex flex-wrap gap-2">
                      <span className={`px-3 py-1 rounded-full text-sm font-medium ${getStoreStyle(detailItem.store)}`}>{detailItem.store}</span>
                      <span className="px-3 py-1 rounded-full text-sm font-medium bg-gray-100 text-gray-600">{detailItem.category}</span>
                  </div>

                  {detailItem.address && (
                      <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(detailItem.address)}`} target="_blank" rel="noopener noreferrer" className="block bg-orange-50 p-4 rounded-xl border border-orange-100 text-orange-800">
                          <div className="flex items-center gap-2 font-bold mb-1"><MapIcon className="w-4 h-4"/> 地址</div>
                          {detailItem.address}
                      </a>
                  )}

                  <div className="bg-gray-50 p-4 rounded-xl">
                      <h3 className="text-gray-500 text-sm font-bold mb-2">備註</h3>
                      <p className="whitespace-pre-wrap text-gray-700">{detailItem.description || '無'}</p>
                  </div>

                  <div className="text-center mt-8">
                      <button onClick={()=>handleDelete(detailItem.id)} className="text-red-500 bg-red-50 hover:bg-red-100 px-4 py-2 rounded-lg text-sm flex items-center justify-center gap-2 w-full">
                          <Trash2 size={16}/> 刪除此商品
                      </button>
                  </div>
              </div>
           </div>
        </div>
      )}

      {/* --- Main Screen --- */}
      <div className="bg-white shadow-sm sticky top-0 z-30 no-print">
          <div className="max-w-3xl mx-auto px-4 py-3 flex justify-between items-center">
              <div className="flex items-center gap-2 text-red-600 font-bold text-xl">
                  <ShoppingBag /> 日本必買 V30
              </div>
              <div className="flex gap-2">
                  <button onClick={()=>setShowSettings(true)} className="p-2 bg-gray-100 rounded-full text-gray-600"><Settings size={20}/></button>
                  <button onClick={()=>setShowImportModal(true)} className="p-2 bg-gray-100 rounded-full text-gray-600 relative">
                      <Upload size={20}/>
                  </button>
                  <button onClick={handleExportData} className="p-2 bg-gray-100 rounded-full text-gray-600"><Download size={20}/></button>
                  <button onClick={togglePdfMode} className={`p-2 rounded-full transition-colors ${pdfMode ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-600'}`}>
                      <Printer size={20}/>
                  </button>
                  <button onClick={openAddForm} className="px-4 py-2 bg-red-600 text-white rounded-full font-bold shadow flex gap-1 items-center"><Plus size={18}/> 新增</button>
              </div>
          </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-4 print:p-0">
          <div className="flex gap-2 overflow-x-auto pb-4 no-print no-scrollbar">
              <select value={filterStore} onChange={e=>setFilterStore(e.target.value)} className="border rounded-lg px-3 py-2 text-sm min-w-[100px] bg-white">
                  <option value="all">所有商店</option>
                  {stores.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}
                  <option value="其他">其他</option>
              </select>
              <select value={filterCategory} onChange={e=>setFilterCategory(e.target.value)} className="border rounded-lg px-3 py-2 text-sm min-w-[100px] bg-white">
                  <option value="all">所有分類</option>
                  {categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
          </div>

          <div className="space-y-4">
              {filteredItems.map(item => (
                  <div key={item.id} className={`bg-white rounded-xl shadow-sm border p-3 flex gap-3 relative transition-all ${pdfMode ? 'cursor-pointer hover:bg-gray-50' : ''}`} onClick={() => { if(pdfMode) handlePdfItemClick(item.id); }}>
                      {pdfMode && (
                          <div className="absolute top-3 left-3 z-20">
                              {pdfSelectedIds.has(item.id) ? <CheckSquare className="w-6 h-6 text-red-600 fill-white" /> : <Square className="w-6 h-6 text-gray-300 fill-white" />}
                          </div>
                      )}
                      <div onClick={!pdfMode ? ()=>{setDetailItem(item); setCurrentImageIndex(0);} : undefined} className="w-24 h-24 bg-gray-100 rounded-lg flex-shrink-0 overflow-hidden cursor-pointer">
                          {item.images[0] ? <img src={item.images[0]} className={`w-full h-full object-cover ${pdfMode && !pdfSelectedIds.has(item.id) ? 'opacity-50' : ''}`} alt="thumb"/> : <div className="w-full h-full flex items-center justify-center text-gray-300"><ImageIcon/></div>}
                      </div>
                      <div className={`flex-1 flex flex-col justify-between min-w-0 ${pdfMode && !pdfSelectedIds.has(item.id) ? 'opacity-50' : ''}`}>
                          <div onClick={!pdfMode ? ()=>{setDetailItem(item); setCurrentImageIndex(0);} : undefined} className="cursor-pointer">
                              <div className="flex justify-between items-start">
                                  <h3 className="font-bold text-lg truncate pr-8">{item.name}</h3>
                                  {item.address && !pdfMode && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.address)}`} target="_blank" rel="noreferrer" onClick={e=>e.stopPropagation()} className="text-orange-500 bg-orange-50 p-1 rounded-full absolute right-3 top-3"><MapIcon size={16}/></a>}
                              </div>
                              <div className="flex gap-2 text-xs mb-1">
                                  <span className={`px-2 py-0.5 rounded ${getStoreStyle(item.store)}`}>{item.store}</span>
                                  <span className="bg-gray-100 px-2 py-0.5 rounded text-gray-600">{item.category}</span>
                                  {item.author && <span className="flex items-center gap-1 text-gray-400"><User size={10}/> {item.author}</span>}
                              </div>
                              <p className="text-xs text-gray-500 line-clamp-1">{item.description}</p>
                          </div>
                          <div className="flex justify-between items-end mt-2 no-print relative z-10">
                              <div className="flex gap-3">
                                  {!pdfMode && (
                                    <>
                                      <button onClick={(e)=>{ e.stopPropagation(); openEditForm(item); }} className="text-gray-500 hover:text-blue-600 p-2 rounded-full hover:bg-blue-50 border shadow-sm"><Pencil size={18}/></button>
                                      <button onClick={(e)=>{ e.stopPropagation(); handleDelete(item.id); }} className="text-gray-500 hover:text-red-600 p-2 rounded-full hover:bg-red-50 border shadow-sm"><Trash2 size={18}/></button>
                                      <button onClick={async(e)=>{ e.stopPropagation(); await updateDoc(doc(db,'artifacts',appId,'public','data','shopping_items',item.id), {isWorthBuying: !item.isWorthBuying}); }} className={`flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full transition-colors ${item.isWorthBuying?'text-blue-600 bg-blue-50 border border-blue-200':'text-gray-400 bg-white border hover:bg-gray-50'}`}>
                                          <ThumbsUp size={16} className={item.isWorthBuying?'fill-current':''}/> {item.isWorthBuying ? '值得買' : '值得買'}
                                      </button>
                                    </>
                                  )}
                              </div>
                              {!pdfMode && (
                                <label className="flex items-center gap-2 cursor-pointer p-1">
                                    <input type="checkbox" checked={item.isPurchased} onClick={e=>e.stopPropagation()} onChange={async()=>{ await updateDoc(doc(db,'artifacts',appId,'public','data','shopping_items',item.id), {isPurchased: !item.isPurchased}); }} className="w-5 h-5 accent-green-600 rounded"/>
                                    <span className={`text-xs font-bold ${item.isPurchased?'text-green-600':'text-gray-400'}`}>{item.isPurchased?'已買':'未買'}</span>
                                </label>
                              )}
                          </div>
                      </div>
                  </div>
              ))}
              {filteredItems.length===0 && <div className="text-center py-10 text-gray-400">尚無項目</div>}
          </div>
      </div>

      {/* --- Form Modal --- */}
      {showForm && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 no-print">
              <div className="bg-white w-full max-w-lg rounded-xl shadow-2xl max-h-[90vh] flex flex-col">
                  <div className="p-4 border-b flex justify-between items-center">
                      <h3 className="font-bold text-lg">{editingItem?'編輯商品':'新增商品'}</h3>
                      <button onClick={()=>setShowForm(false)}><X/></button>
                  </div>
                  <div className="p-4 overflow-y-auto space-y-4">
                      {/* Image Uploader */}
                      <div>
                          <label className="block text-sm font-bold text-gray-700 mb-2">商品圖片</label>
                          <div className="grid grid-cols-3 gap-2">
                              {formData.images.map((img, idx) => (
                                  <div key={idx} className="aspect-square bg-gray-100 rounded-lg border border-dashed border-gray-300 relative group overflow-hidden flex items-center justify-center cursor-pointer" onClick={() => { if (img) { setActiveImgSlot(idx); setCurrentProcessingImage(img); setCropMode('crop'); } else { setActiveImgSlot(idx); fileInputRef.current.click(); } }}>
                                      {img ? (
                                          <>
                                            <img src={img} className="w-full h-full object-cover"/>
                                            <button onClick={(e)=>{ e.stopPropagation(); const newImgs = [...formData.images]; newImgs[idx] = null; setFormData({...formData, images: newImgs}); }} className="absolute top-1 right-1 bg-red-500 text-white p-1 rounded-full"><X size={12}/></button>
                                          </>
                                      ) : (
                                          <div className="flex flex-col items-center text-gray-400"><FileImage className="mb-1"/><span className="text-[10px]">選擇照片</span></div>
                                      )}
                                  </div>
                              ))}
                          </div>
                          <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={(e)=>handleFileSelect(e, activeImgSlot)}/>
                          
                          {formData.images.some(img=>img) && (
                              <div className="mt-2 text-right">
                                <button onClick={()=>{ const firstImg = formData.images.find(i=>i); if(firstImg) { setCurrentProcessingImage(firstImg); setCropMode('ocr'); } }} disabled={isOcrLoading} className="text-xs inline-flex items-center gap-1 text-blue-600 border border-blue-200 bg-blue-50 px-3 py-1.5 rounded-full">
                                    {isOcrLoading ? <Loader2 className="animate-spin" size={14}/> : <ScanText size={14}/>} {isOcrLoading ? '辨識中...' : '擷取圖片說明 (OCR)'}
                                </button>
                              </div>
                          )}
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                          <div>
                              <label className="block text-sm font-bold text-gray-700 mb-1">名稱</label>
                              <input type="text" className="w-full border rounded px-3 py-2" value={formData.name} onChange={e=>setFormData({...formData, name: e.target.value})} placeholder="必填"/>
                          </div>
                          <div>
                              <label className="block text-sm font-bold text-gray-700 mb-1">新增者</label>
                              <select className="w-full border rounded px-3 py-2 bg-white" value={formData.author} onChange={e=>setFormData({...formData, author: e.target.value})}>
                                  {availableAuthors.map(a=><option key={a.id} value={a.name}>{a.name}</option>)}
                                  <option value="custom">+ 自訂...</option>
                              </select>
                              {formData.author==='custom' && <input type="text" placeholder="輸入新增者姓名" className="mt-1 w-full border rounded px-2 py-1" value={formData.customAuthor} onChange={e=>setFormData({...formData, customAuthor: e.target.value})}/>}
                          </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                          <div>
                              <label className="block text-sm font-bold text-gray-700 mb-1">商店</label>
                              <select className="w-full border rounded px-3 py-2 bg-white" value={formData.store} onChange={e=>setFormData({...formData, store: e.target.value})}>
                                  {stores.map(s=><option key={s.id} value={s.name}>{s.name}</option>)}
                                  <option value="其他">其他</option>
                                  <option value="custom">+ 自訂...</option>
                              </select>
                              {formData.store==='custom' && <input type="text" placeholder="輸入商店名稱" className="mt-1 w-full border rounded px-2 py-1" value={formData.customStore} onChange={e=>setFormData({...formData, customStore: e.target.value})}/>}
                          </div>
                          <div>
                              <label className="block text-sm font-bold text-gray-700 mb-1">分類</label>
                              <select className="w-full border rounded px-3 py-2 bg-white" value={formData.category} onChange={e=>setFormData({...formData, category: e.target.value})}>
                                  {categories.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}
                                  <option value="custom">+ 自訂...</option>
                              </select>
                              {formData.category==='custom' && <input type="text" placeholder="輸入分類名稱" className="mt-1 w-full border rounded px-2 py-1" value={formData.customCategory} onChange={e=>setFormData({...formData, customCategory: e.target.value})}/>}
                          </div>
                      </div>

                      <div>
                          <label className="block text-sm font-bold text-gray-700 mb-1">地址</label>
                          <input type="text" className="w-full border rounded px-3 py-2" value={formData.address} onChange={e=>setFormData({...formData, address: e.target.value})}/>
                      </div>

                      <div>
                          <label className="block text-sm font-bold text-gray-700 mb-1">說明</label>
                          <textarea className="w-full border rounded px-3 py-2 h-24" value={formData.description} onChange={e=>setFormData({...formData, description: e.target.value})} placeholder="可手動輸入或使用上方OCR按鈕擷取"></textarea>
                      </div>
                  </div>
                  <div className="p-4 border-t flex gap-3">
                      <button onClick={()=>setShowForm(false)} className="flex-1 py-2 text-gray-600 bg-gray-100 rounded-lg">取消</button>
                      <button onClick={handleSubmit} disabled={isSubmitting} className="flex-1 py-2 bg-red-600 text-white font-bold rounded-lg flex justify-center items-center gap-2">
                          {isSubmitting ? <Loader2 className="animate-spin"/> : <Save size={18}/>} 儲存
                      </button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
}
