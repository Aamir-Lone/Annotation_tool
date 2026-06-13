// YOLO Web Annotation Tool Logic

// UI Elements
const elFolderPathInput = document.getElementById('folder-path-input');
const elBtnBrowseFolder = document.getElementById('btn-browse-folder');
const elBtnLoadFolder = document.getElementById('btn-load-folder');
const elDirStatus = document.getElementById('dir-status');

const elFilterAll = document.getElementById('filter-all');
const elFilterPending = document.getElementById('filter-pending');
const elFilterCompleted = document.getElementById('filter-completed');
const elImageSearch = document.getElementById('image-search');
const elImageList = document.getElementById('image-list');

const elCurrentFilename = document.getElementById('current-filename');
const elCurrentDimensions = document.getElementById('current-dimensions');
const elZoomValue = document.getElementById('zoom-value');
const elCanvasContainer = document.getElementById('canvas-container-el');
const elCanvas = document.getElementById('annotation-canvas');
const elNoImagePlaceholder = document.getElementById('no-image-placeholder');

const elToolDraw = document.getElementById('tool-draw');
const elToolPan = document.getElementById('tool-pan');
const elToolZoomIn = document.getElementById('tool-zoom-in');
const elToolZoomOut = document.getElementById('tool-zoom-out');
const elToolZoomReset = document.getElementById('tool-zoom-reset');

const elBtnSave = document.getElementById('btn-save');
const elAutosaveToggle = document.getElementById('autosave-toggle');
const elBtnClearAll = document.getElementById('btn-clear-all');
const elClassInput = document.getElementById('class-input');
const elBtnAddClass = document.getElementById('btn-add-class');
const elClassList = document.getElementById('class-list');
const elBoxesList = document.getElementById('boxes-list');
const elHotkeysLegendList = document.getElementById('hotkeys-legend-list');

const elCntAll = document.getElementById('cnt-all');
const elCntPending = document.getElementById('cnt-pending');
const elCntCompleted = document.getElementById('cnt-completed');
const elCntClasses = document.getElementById('cnt-classes');
const elCntBoxes = document.getElementById('cnt-boxes');

// Application State
let images = [];
let classes = [];
let currentImage = null;
let activeClassIndex = 0;
let annotations = []; // In YOLO format: { class_id, x, y, w, h }
let selectedBoxIndex = -1;

let zoom = 1.0;
let pan = { x: 0, y: 0 };
let activeTool = 'draw'; // 'draw' or 'pan'

// Canvas and Drawing State
const ctx = elCanvas.getContext('2d');
let imageObj = new Image();
let isImageLoaded = false;
let isDrawing = false;
let isPanning = false;
let isMoving = false;
let isResizing = false;
let resizeHandle = null; // 'tl', 'tr', 'bl', 'br', 't', 'b', 'l', 'r'
let dragStart = { x: 0, y: 0 };
let lastMousePos = { x: 0, y: 0 };
let mouseOnCanvas = { x: 0, y: 0 };
let isMouseOverCanvas = false;

const HANDLE_SIZE = 8; // Size of resize handles in pixels

const CLASS_COLORS = [
    '#7c3aed', // violet
    '#10b981', // emerald
    '#f59e0b', // amber
    '#06b6d4', // cyan
    '#ec4899', // pink
    '#3b82f6', // blue
    '#f97316', // orange
    '#eab308', // yellow
    '#14b8a6', // teal
    '#84cc16'  // lime
];

function getClassColor(index) {
    return CLASS_COLORS[index % CLASS_COLORS.length];
}

// Initialize
window.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    
    // Auto-load last folder if saved in localStorage
    const savedFolder = localStorage.getItem('annotator_folder');
    if (savedFolder) {
        elFolderPathInput.value = savedFolder;
        loadFolder();
    }
});

// Setup Event Listeners
function setupEventListeners() {
    elBtnLoadFolder.addEventListener('click', loadFolder);
    elBtnBrowseFolder.addEventListener('click', browseFolder);
    elFolderPathInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') loadFolder();
    });

    // Image list selection
    elImageList.addEventListener('click', (e) => {
        const item = e.target.closest('.image-item');
        if (item) {
            const filename = item.dataset.name;
            selectImage(filename);
        }
    });

    // Filtering
    const filterTabs = [elFilterAll, elFilterPending, elFilterCompleted];
    filterTabs.forEach(tab => {
        tab.addEventListener('click', () => {
            filterTabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            renderImageList();
        });
    });
    elImageSearch.addEventListener('input', renderImageList);

    // Classes management
    elBtnAddClass.addEventListener('click', addClassFromInput);
    elClassInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') addClassFromInput();
    });

    // Tools
    elToolDraw.addEventListener('click', () => setTool('draw'));
    elToolPan.addEventListener('click', () => setTool('pan'));
    elToolZoomIn.addEventListener('click', () => adjustZoom(0.1));
    elToolZoomOut.addEventListener('click', () => adjustZoom(-0.1));
    elToolZoomReset.addEventListener('click', resetZoomAndPan);

    // Global buttons
    elBtnSave.addEventListener('click', saveAnnotations);
    elBtnClearAll.addEventListener('click', clearAllAnnotations);

    const elBtnFinish = document.getElementById('btn-finish');
    if (elBtnFinish) elBtnFinish.addEventListener('click', finishDataset);

    // Prev / Next Buttons
    const elBtnPrevImage = document.getElementById('btn-prev-image');
    const elBtnNextImage = document.getElementById('btn-next-image');
    if (elBtnPrevImage) elBtnPrevImage.addEventListener('click', () => navigateImages(-1));
    if (elBtnNextImage) elBtnNextImage.addEventListener('click', () => navigateImages(1));

    // Canvas Events
    elCanvas.addEventListener('mousedown', handleMouseDown);
    elCanvas.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    elCanvas.addEventListener('wheel', handleWheel, { passive: false });

    // Canvas hover tracking for guide lines
    elCanvas.addEventListener('mouseenter', () => {
        isMouseOverCanvas = true;
        redraw();
    });
    elCanvas.addEventListener('mouseleave', () => {
        isMouseOverCanvas = false;
        redraw();
    });

    // Keyboard Shortcuts
    window.addEventListener('keydown', handleKeyDown);
    
    // Prevent default context menu on canvas to allow easy panning with right click
    elCanvas.addEventListener('contextmenu', e => e.preventDefault());
}

// Set active drawing tool
function setTool(tool) {
    activeTool = tool;
    elToolDraw.classList.toggle('active', tool === 'draw');
    elToolPan.classList.toggle('active', tool === 'pan');
    if (tool === 'pan') {
        elCanvasContainer.classList.add('panning');
    } else {
        elCanvasContainer.classList.remove('panning');
    }
}

// Browse local folder on host
async function browseFolder() {
    try {
        elDirStatus.textContent = "Browsing folders...";
        elDirStatus.style.color = "var(--text-muted)";
        const response = await fetch('/api/browse_dir');
        const data = await response.json();
        if (response.ok && data.path) {
            elFolderPathInput.value = data.path;
            await loadFolder();
        } else if (response.ok && !data.path) {
            elDirStatus.textContent = "Browse cancelled";
            elDirStatus.style.color = "var(--text-secondary)";
        } else {
            elDirStatus.textContent = `Browse error: ${data.error || 'unknown'}`;
            elDirStatus.style.color = "var(--danger)";
        }
    } catch (err) {
        elDirStatus.textContent = `Browse connection error: ${err.message}`;
        elDirStatus.style.color = "var(--danger)";
    }
}

// --- Dynamic Directory Loader API ---
async function loadFolder() {
    const path = elFolderPathInput.value.trim();
    if (!path) return;

    const previousFolder = localStorage.getItem('annotator_folder');
    const startFresh = (path !== previousFolder);

    try {
        const response = await fetch('/api/select_dir', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: path })
        });
        const data = await response.json();
        
        if (response.ok) {
            elDirStatus.textContent = `Connected: ${data.dir}`;
            elDirStatus.style.color = 'var(--success)';
            
            // Save folder to localStorage
            localStorage.setItem('annotator_folder', path);
            
            // Reload classes
            await loadClasses();

            // Handle image selection restoration vs fresh start
            if (startFresh) {
                localStorage.removeItem('annotator_image');
                currentImage = null;
            } else {
                currentImage = localStorage.getItem('annotator_image');
            }

            await fetchImages();
        } else {
            elDirStatus.textContent = `Error: ${data.error}`;
            elDirStatus.style.color = 'var(--danger)';
        }
    } catch (err) {
        elDirStatus.textContent = `Connection error: ${err.message}`;
        elDirStatus.style.color = 'var(--danger)';
    }
}

// Load classes list from classes.txt
async function loadClasses() {
    try {
        const response = await fetch('/api/classes');
        let data = await response.json();
        
        classes = data || [];
        renderClasses();
    } catch (err) {
        console.error("Failed to load classes:", err);
        classes = [];
        renderClasses();
    }
}

async function saveClassesToServer() {
    try {
        await fetch('/api/classes', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ classes: classes })
        });
    } catch (err) {
        console.error("Failed to save classes to server:", err);
    }
}

// Fetch list of images in current folder
async function fetchImages() {
    try {
        const response = await fetch('/api/images');
        const data = await response.json();
        if (response.ok) {
            images = data.images;
            renderImageList();
            
            // Check if our currentImage is valid in the loaded folder
            const imageExists = images.some(img => img.name === currentImage);
            if (imageExists) {
                await selectImage(currentImage);
            } else if (images.length > 0) {
                // If not valid or empty, auto-select the first one
                await selectImage(images[0].name);
            } else {
                // No images in directory
                currentImage = null;
                localStorage.removeItem('annotator_image');
                elCurrentFilename.textContent = "No images in directory";
                elCurrentDimensions.textContent = "0 x 0 px";
                elNoImagePlaceholder.style.display = 'flex';
                // Clear canvas
                ctx.clearRect(0, 0, elCanvas.width, elCanvas.height);
                isImageLoaded = false;
                annotations = [];
                renderBoxesList();
                updateImageCounter();
            }
        }
    } catch (err) {
        console.error("Failed to fetch images:", err);
    }
}

// Render image list in sidebar
function renderImageList() {
    const activeTab = document.querySelector('.filter-tab.active');
    const filter = activeTab ? activeTab.dataset.filter : 'all';
    const query = elImageSearch.value.toLowerCase().trim();

    // Stats
    let allCount = images.length;
    let completedCount = images.filter(i => i.annotated).length;
    let pendingCount = allCount - completedCount;

    elCntAll.textContent = allCount;
    elCntPending.textContent = pendingCount;
    elCntCompleted.textContent = completedCount;

    elImageList.innerHTML = '';
    
    images.forEach(img => {
        // Filter criteria
        const matchesQuery = img.name.toLowerCase().includes(query);
        const matchesFilter = 
            filter === 'all' || 
            (filter === 'completed' && img.annotated) || 
            (filter === 'pending' && !img.annotated);

        if (matchesQuery && matchesFilter) {
            const li = document.createElement('li');
            li.className = `image-item ${currentImage === img.name ? 'active' : ''}`;
            li.dataset.name = img.name;
            
            const nameSpan = document.createElement('span');
            nameSpan.className = 'image-item-name';
            nameSpan.textContent = img.name;
            nameSpan.title = img.name;
            
            const badgeSpan = document.createElement('span');
            badgeSpan.className = `status-badge ${img.annotated ? 'completed' : ''}`;
            
            li.appendChild(nameSpan);
            li.appendChild(badgeSpan);
            elImageList.appendChild(li);
        }
    });
}

// Select/load image
async function selectImage(filename) {
    if (elAutosaveToggle.checked && currentImage && currentImage !== filename) {
        await saveAnnotations();
    }
    
    currentImage = filename;
    localStorage.setItem('annotator_image', filename);
    selectedBoxIndex = -1;
    isImageLoaded = false;
    
    // Highlight list element
    document.querySelectorAll('.image-item').forEach(el => {
        el.classList.toggle('active', el.dataset.name === filename);
    });

    elCurrentFilename.textContent = filename;
    elNoImagePlaceholder.style.display = 'none';

    // Load Image
    imageObj.src = `/api/image?name=${encodeURIComponent(filename)}`;
    imageObj.onload = async () => {
        isImageLoaded = true;
        elCurrentDimensions.textContent = `${imageObj.width} x ${imageObj.height} px`;
        resetZoomAndPan();
        await loadAnnotations(filename);
        updateImageCounter();
        redraw();
    };
}

// Load annotations from server
async function loadAnnotations(filename) {
    try {
        const response = await fetch(`/api/annotations?name=${encodeURIComponent(filename)}`);
        if (response.ok) {
            annotations = await response.json();
            renderBoxesList();
        }
    } catch (err) {
        console.error("Failed to load annotations:", err);
    }
}

// Save annotations to server
async function saveAnnotations() {
    if (!currentImage) return;

    try {
        const response = await fetch('/api/annotations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: currentImage,
                annotations: annotations
            })
        });
        const data = await response.json();
        
        if (response.ok && data.success) {
            // Update completion status in local image list
            const localImg = images.find(img => img.name === currentImage);
            if (localImg) {
                localImg.annotated = annotations.length > 0;
                renderImageList();
            }
        }
    } catch (err) {
        console.error("Failed to save annotations:", err);
    }
}

// Clear all annotations
function clearAllAnnotations() {
    if (annotations.length === 0) return;
    if (confirm("Are you sure you want to delete all bounding boxes for this image?")) {
        annotations = [];
        selectedBoxIndex = -1;
        renderBoxesList();
        redraw();
        if (elAutosaveToggle.checked) saveAnnotations();
    }
}

// Add class
async function addClassFromInput() {
    const value = elClassInput.value.trim();
    if (!value) return;
    
    if (classes.includes(value)) {
        alert("Class already exists.");
        return;
    }
    
    classes.push(value);
    elClassInput.value = '';
    await saveClassesToServer();
    renderClasses();
    activeClassIndex = classes.length - 1;
    highlightActiveElements();
}

// Delete a class
async function deleteClass(index) {
    const className = classes[index];
    if (confirm(`Are you sure you want to delete class "${className}"? This will delete annotations of this class on the current image and shift other classes' indices.`)) {
        
        // Remove from classes list
        classes.splice(index, 1);

        // Remove annotations of this class on active image, and shift indices of subsequent classes
        annotations = annotations.filter(ann => ann.class_id !== index);
        annotations.forEach(ann => {
            if (ann.class_id > index) {
                ann.class_id--;
            }
        });

        // Adjust active class selection
        if (classes.length === 0) {
            activeClassIndex = -1;
        } else if (activeClassIndex === index) {
            activeClassIndex = 0;
        } else if (activeClassIndex > index) {
            activeClassIndex--;
        }

        // Save class updates to server
        await saveClassesToServer();
        renderClasses();
        renderBoxesList();
        redraw();
        if (elAutosaveToggle.checked) await saveAnnotations();
    }
}

// Render class list
function renderClasses() {
    elClassList.innerHTML = '';
    elCntClasses.textContent = classes.length;
    
    classes.forEach((c, index) => {
        const color = getClassColor(index);
        const li = document.createElement('li');
        li.className = `class-item ${activeClassIndex === index ? 'active' : ''}`;
        li.dataset.index = index;
        li.addEventListener('click', () => {
            activeClassIndex = index;
            highlightActiveElements();
        });

        const colorDot = document.createElement('span');
        colorDot.className = 'class-color-dot';
        colorDot.style.backgroundColor = color;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'class-name';
        nameSpan.textContent = c;

        const countSpan = document.createElement('span');
        countSpan.className = 'class-count';
        // count annotations of this class on the current image
        const count = annotations.filter(ann => ann.class_id === index).length;
        countSpan.textContent = count;

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn-delete-class';
        deleteBtn.title = `Delete class "${c}"`;
        deleteBtn.innerHTML = '&times;';
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteClass(index);
        });

        li.appendChild(colorDot);
        li.appendChild(nameSpan);
        li.appendChild(countSpan);
        li.appendChild(deleteBtn);
        elClassList.appendChild(li);
    });

    renderHotkeysLegend();
}

function highlightActiveElements() {
    document.querySelectorAll('.class-item').forEach((el, index) => {
        el.classList.toggle('active', activeClassIndex === index);
    });
}

// Render lists of box annotations
function renderBoxesList() {
    elBoxesList.innerHTML = '';
    elCntBoxes.textContent = annotations.length;

    annotations.forEach((ann, index) => {
        const className = classes[ann.class_id] || `Class ${ann.class_id}`;
        const color = getClassColor(ann.class_id);

        const li = document.createElement('li');
        li.className = `box-item ${selectedBoxIndex === index ? 'active' : ''}`;
        li.dataset.index = index;
        
        li.addEventListener('click', (e) => {
            // If click was on delete button, do not select
            if (e.target.closest('.btn-delete-box')) return;
            selectedBoxIndex = index;
            renderBoxesList();
            redraw();
        });

        const colorBadge = document.createElement('span');
        colorBadge.className = 'box-color-badge';
        colorBadge.style.backgroundColor = color;

        const infoDiv = document.createElement('div');
        infoDiv.className = 'box-info';

        const nameSpan = document.createElement('span');
        nameSpan.className = 'box-info-name';
        nameSpan.textContent = className;

        const coordsSpan = document.createElement('span');
        coordsSpan.className = 'box-info-coords';
        coordsSpan.textContent = `x:${ann.x.toFixed(2)} y:${ann.y.toFixed(2)} w:${ann.w.toFixed(2)} h:${ann.h.toFixed(2)}`;

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'btn-delete-box';
        deleteBtn.title = "Delete bounding box";
        deleteBtn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>`;
        deleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            deleteAnnotation(index);
        });

        infoDiv.appendChild(nameSpan);
        infoDiv.appendChild(coordsSpan);
        li.appendChild(colorBadge);
        li.appendChild(infoDiv);
        li.appendChild(deleteBtn);
        elBoxesList.appendChild(li);
    });

    // Also update class counts on the classes UI list
    document.querySelectorAll('.class-item').forEach((el, index) => {
        const countSpan = el.querySelector('.class-count');
        if (countSpan) {
            const count = annotations.filter(ann => ann.class_id === index).length;
            countSpan.textContent = count;
        }
    });
}

function deleteAnnotation(index) {
    annotations.splice(index, 1);
    if (selectedBoxIndex === index) {
        selectedBoxIndex = -1;
    } else if (selectedBoxIndex > index) {
        selectedBoxIndex--;
    }
    renderBoxesList();
    redraw();
    if (elAutosaveToggle.checked) saveAnnotations();
}

// Render class hotkeys list helper
function renderHotkeysLegend() {
    elHotkeysLegendList.innerHTML = '';
    const maxHotkeys = Math.min(classes.length, 10);
    for (let i = 0; i < maxHotkeys; i++) {
        const key = i === 9 ? 0 : i + 1;
        const item = document.createElement('div');
        item.className = 'hotkey-item';
        item.innerHTML = `<span>Select "${classes[i]}"</span><kbd>${key}</kbd>`;
        elHotkeysLegendList.appendChild(item);
    }
}

// Reset Zoom & Pan
function resetZoomAndPan() {
    if (!isImageLoaded) return;
    
    // Size canvas to fill its container
    const rect = elCanvasContainer.getBoundingClientRect();
    elCanvas.width = rect.width;
    elCanvas.height = rect.height;

    // Center image and fit to screen
    const ratioX = rect.width / imageObj.width;
    const ratioY = rect.height / imageObj.height;
    zoom = Math.min(ratioX, ratioY, 1.0) * 0.9; // Scale to fit 90% of screen
    
    // Center alignment
    pan.x = (rect.width - imageObj.width * zoom) / 2 / zoom;
    pan.y = (rect.height - imageObj.height * zoom) / 2 / zoom;

    updateZoomDisplay();
    redraw();
}

function adjustZoom(delta) {
    const oldZoom = zoom;
    zoom = Math.max(0.1, Math.min(10.0, zoom + delta));
    
    // Zoom relative to center of canvas
    const cx = elCanvas.width / 2;
    const cy = elCanvas.height / 2;
    
    // Adjust pan coordinates so zoom centers on screen center
    pan.x = pan.x - (cx / oldZoom - cx / zoom);
    pan.y = pan.y - (cy / oldZoom - cy / zoom);

    updateZoomDisplay();
    redraw();
}

function updateZoomDisplay() {
    elZoomValue.textContent = `${Math.round(zoom * 100)}%`;
}

// Convert from Screen coordinates to Image coordinates
function screenToImage(sx, sy) {
    return {
        x: sx / zoom - pan.x,
        y: sy / zoom - pan.y
    };
}

// Convert from Image coordinates to Screen coordinates
function imageToScreen(ix, iy) {
    return {
        x: (ix + pan.x) * zoom,
        y: (iy + pan.y) * zoom
    };
}

// Convert YOLO format annotation to absolute pixel coordinates { left, top, width, height }
function yoloToPixel(ann) {
    const w = ann.w * imageObj.width;
    const h = ann.h * imageObj.height;
    const l = (ann.x * imageObj.width) - w / 2;
    const t = (ann.y * imageObj.height) - h / 2;
    return { l, t, w, h };
}

// Convert absolute pixel coordinates to YOLO format
function pixelToYolo(l, t, w, h, class_id) {
    const x = (l + w / 2) / imageObj.width;
    const y = (t + h / 2) / imageObj.height;
    const nw = w / imageObj.width;
    const nh = h / imageObj.height;
    return { class_id, x, y, w: nw, h: nh };
}

// Hit-testing box and its handles
function getHitHandle(ix, iy, ann) {
    const box = yoloToPixel(ann);
    const screenBox = {
        l: (box.l + pan.x) * zoom,
        t: (box.t + pan.y) * zoom,
        w: box.w * zoom,
        h: box.h * zoom
    };

    // Calculate handle positions on canvas
    const handles = {
        tl: { x: screenBox.l, y: screenBox.t },
        tr: { x: screenBox.l + screenBox.w, y: screenBox.t },
        bl: { x: screenBox.l, y: screenBox.t + screenBox.h },
        br: { x: screenBox.l + screenBox.w, y: screenBox.t + screenBox.h },
        t: { x: screenBox.l + screenBox.w / 2, y: screenBox.t },
        b: { x: screenBox.l + screenBox.w / 2, y: screenBox.t + screenBox.h },
        l: { x: screenBox.l, y: screenBox.t + screenBox.h / 2 },
        r: { x: screenBox.l + screenBox.w, y: screenBox.t + screenBox.h / 2 }
    };

    // Convert mouse position to screen pixels relative to canvas
    const mouseScreen = imageToScreen(ix, iy);

    for (const [name, pos] of Object.entries(handles)) {
        const dist = Math.hypot(mouseScreen.x - pos.x, mouseScreen.y - pos.y);
        if (dist <= HANDLE_SIZE) {
            return name;
        }
    }
    return null;
}

function isInsideBox(ix, iy, ann) {
    const box = yoloToPixel(ann);
    return ix >= box.l && ix <= box.l + box.w && iy >= box.t && iy <= box.t + box.h;
}

// --- Canvas Drawing Routine ---
function redraw() {
    ctx.clearRect(0, 0, elCanvas.width, elCanvas.height);
    
    if (!isImageLoaded) return;

    // Save context state
    ctx.save();
    
    // Draw the image
    const drawX = pan.x * zoom;
    const drawY = pan.y * zoom;
    const drawW = imageObj.width * zoom;
    const drawH = imageObj.height * zoom;
    ctx.drawImage(imageObj, drawX, drawY, drawW, drawH);
    
    // Draw annotations
    annotations.forEach((ann, index) => {
        const box = yoloToPixel(ann);
        const screenBox = {
            l: (box.l + pan.x) * zoom,
            t: (box.t + pan.y) * zoom,
            w: box.w * zoom,
            h: box.h * zoom
        };

        const color = getClassColor(ann.class_id);
        const isSelected = index === selectedBoxIndex;

        // Draw bounding box
        ctx.strokeStyle = color;
        ctx.lineWidth = isSelected ? 3 : 2;
        if (isSelected) {
            ctx.setLineDash([6, 4]); // Dashed line for selection
        } else {
            ctx.setLineDash([]);
        }
        ctx.strokeRect(screenBox.l, screenBox.t, screenBox.w, screenBox.h);
        ctx.setLineDash([]); // Reset dash

        // Draw class label badge on box
        ctx.fillStyle = color;
        const className = classes[ann.class_id] || `Class ${ann.class_id}`;
        ctx.font = "bold 12px Outfit, sans-serif";
        const textWidth = ctx.measureText(className).width;
        ctx.fillRect(screenBox.l, screenBox.t - 20, textWidth + 12, 20);
        ctx.fillStyle = "white";
        ctx.fillText(className, screenBox.l + 6, screenBox.t - 5);

        // Draw resize handles if selected
        if (isSelected) {
            ctx.fillStyle = "white";
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;

            const half = HANDLE_SIZE / 2;
            const handlePositions = [
                { x: screenBox.l, y: screenBox.t }, // TL
                { x: screenBox.l + screenBox.w, y: screenBox.t }, // TR
                { x: screenBox.l, y: screenBox.t + screenBox.h }, // BL
                { x: screenBox.l + screenBox.w, y: screenBox.t + screenBox.h }, // BR
                { x: screenBox.l + screenBox.w / 2, y: screenBox.t }, // T
                { x: screenBox.l + screenBox.w / 2, y: screenBox.t + screenBox.h }, // B
                { x: screenBox.l, y: screenBox.t + screenBox.h / 2 }, // L
                { x: screenBox.l + screenBox.w, y: screenBox.t + screenBox.h / 2 }  // R
            ];

            handlePositions.forEach(pos => {
                ctx.fillRect(pos.x - half, pos.y - half, HANDLE_SIZE, HANDLE_SIZE);
                ctx.strokeRect(pos.x - half, pos.y - half, HANDLE_SIZE, HANDLE_SIZE);
            });
        }
    });

    // Draw active drawing box in progress
    if (isDrawing && activeTool === 'draw') {
        const color = getClassColor(activeClassIndex);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        
        const startScreen = imageToScreen(dragStart.x, dragStart.y);
        const currentScreen = imageToScreen(mouseOnCanvas.x, mouseOnCanvas.y);
        
        const l = Math.min(startScreen.x, currentScreen.x);
        const t = Math.min(startScreen.y, currentScreen.y);
        const w = Math.abs(startScreen.x - currentScreen.x);
        const h = Math.abs(startScreen.y - currentScreen.y);
        
        ctx.strokeRect(l, t, w, h);
    }

    // Draw reference/guide lines (crosshairs)
    if (activeTool === 'draw' && isMouseOverCanvas && mouseOnCanvas && isImageLoaded && !isPanning && !isMoving && !isResizing) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);

        const mouseScreen = imageToScreen(mouseOnCanvas.x, mouseOnCanvas.y);

        // Horizontal line
        ctx.beginPath();
        ctx.moveTo(0, mouseScreen.y);
        ctx.lineTo(elCanvas.width, mouseScreen.y);
        ctx.stroke();

        // Vertical line
        ctx.beginPath();
        ctx.moveTo(mouseScreen.x, 0);
        ctx.lineTo(mouseScreen.x, elCanvas.height);
        ctx.stroke();

        ctx.setLineDash([]); // Reset dash
    }

    ctx.restore();
}

// --- Mouse Events ---
function handleMouseDown(e) {
    if (!isImageLoaded) return;

    const rect = elCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    lastMousePos = { x: e.clientX, y: e.clientY };
    const imgPos = screenToImage(mouseX, mouseY);
    mouseOnCanvas = imgPos;

    // Pan with middle click / right click or while in Pan tool or spacebar held
    if (e.button === 1 || e.button === 2 || activeTool === 'pan' || e.shiftKey) {
        isPanning = true;
        elCanvasContainer.classList.add('panning');
        return;
    }

    if (e.button === 0 && activeTool === 'draw') {
        if (classes.length === 0) {
            alert("Please add at least one class in the panel before drawing bounding boxes.");
            return;
        }
        // First check if user clicked on resize handle of currently selected box
        if (selectedBoxIndex !== -1) {
            const handle = getHitHandle(imgPos.x, imgPos.y, annotations[selectedBoxIndex]);
            if (handle) {
                isResizing = true;
                resizeHandle = handle;
                dragStart = { ...imgPos };
                return;
            }
        }

        // Check if user clicked inside another box to select it
        let hitIndex = -1;
        // Search backwards to select the topmost box if overlapping
        for (let i = annotations.length - 1; i >= 0; i--) {
            if (isInsideBox(imgPos.x, imgPos.y, annotations[i])) {
                hitIndex = i;
                break;
            }
        }

        if (hitIndex !== -1) {
            selectedBoxIndex = hitIndex;
            isMoving = true;
            dragStart = { ...imgPos };
            renderBoxesList();
            redraw();
            return;
        }

        // Otherwise start drawing a new bounding box
        selectedBoxIndex = -1;
        isDrawing = true;
        dragStart = { ...imgPos };
        renderBoxesList();
        redraw();
    }
}

function handleMouseMove(e) {
    if (!isImageLoaded) return;

    const rect = elCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const imgPos = screenToImage(mouseX, mouseY);
    mouseOnCanvas = imgPos;

    const dx = e.clientX - lastMousePos.x;
    const dy = e.clientY - lastMousePos.y;
    lastMousePos = { x: e.clientX, y: e.clientY };

    if (isPanning) {
        // Adjust pan in image pixel coordinates
        pan.x += dx / zoom;
        pan.y += dy / zoom;
        redraw();
        return;
    }

    if (isMoving && selectedBoxIndex !== -1) {
        // Drag the bounding box body
        const ann = annotations[selectedBoxIndex];
        const box = yoloToPixel(ann);
        
        let newL = box.l + (dx / zoom);
        let newT = box.t + (dy / zoom);

        // Constrain box within image bounds
        newL = Math.max(0, Math.min(imageObj.width - box.w, newL));
        newT = Math.max(0, Math.min(imageObj.height - box.h, newT));

        annotations[selectedBoxIndex] = pixelToYolo(newL, newT, box.w, box.h, ann.class_id);
        renderBoxesList();
        redraw();
        return;
    }

    if (isResizing && selectedBoxIndex !== -1) {
        // Drag a corner handle
        const ann = annotations[selectedBoxIndex];
        const box = yoloToPixel(ann);
        let l = box.l;
        let t = box.t;
        let r = box.l + box.w;
        let b = box.t + box.h;

        const imgDx = dx / zoom;
        const imgDy = dy / zoom;

        // Resize logic based on handle
        if (resizeHandle.includes('l')) l = Math.min(r - 5, Math.max(0, l + imgDx));
        if (resizeHandle.includes('r')) r = Math.max(l + 5, Math.min(imageObj.width, r + imgDx));
        if (resizeHandle.includes('t')) t = Math.min(b - 5, Math.max(0, t + imgDy));
        if (resizeHandle.includes('b')) b = Math.max(t + 5, Math.min(imageObj.height, b + imgDy));

        annotations[selectedBoxIndex] = pixelToYolo(l, t, r - l, b - t, ann.class_id);
        renderBoxesList();
        redraw();
        return;
    }

    if (isDrawing) {
        redraw();
        return;
    }

    // Set cursors depending on hovering targets
    let cursorSet = false;
    if (selectedBoxIndex !== -1 && !isDrawing) {
        const handle = getHitHandle(imgPos.x, imgPos.y, annotations[selectedBoxIndex]);
        if (handle) {
            if (handle === 'tl' || handle === 'br') elCanvas.style.cursor = 'nwse-resize';
            else if (handle === 'tr' || handle === 'bl') elCanvas.style.cursor = 'nesw-resize';
            else if (handle === 't' || handle === 'b') elCanvas.style.cursor = 'ns-resize';
            else if (handle === 'l' || handle === 'r') elCanvas.style.cursor = 'ew-resize';
            cursorSet = true;
        }
    }
    
    if (!cursorSet) {
        // Default cursor
        if (activeTool === 'pan') {
            elCanvas.style.cursor = 'grab';
        } else {
            elCanvas.style.cursor = 'crosshair';
        }
    }

    // Trigger redraw for reference/guide lines on hover
    if (activeTool === 'draw') {
        redraw();
    }
}

function handleMouseUp(e) {
    if (isPanning) {
        isPanning = false;
        if (activeTool !== 'pan') {
            elCanvasContainer.classList.remove('panning');
        }
    }

    if (isMoving) {
        isMoving = false;
        if (elAutosaveToggle.checked) saveAnnotations();
    }

    if (isResizing) {
        isResizing = false;
        resizeHandle = null;
        if (elAutosaveToggle.checked) saveAnnotations();
    }

    if (isDrawing) {
        isDrawing = false;
        
        // Finalize drawing box
        const l = Math.max(0, Math.min(dragStart.x, mouseOnCanvas.x));
        const t = Math.max(0, Math.min(dragStart.y, mouseOnCanvas.y));
        const r = Math.max(0, Math.min(imageObj.width, Math.max(dragStart.x, mouseOnCanvas.x)));
        const b = Math.max(0, Math.min(imageObj.height, Math.max(dragStart.y, mouseOnCanvas.y)));

        const w = r - l;
        const h = b - t;

        // Bounding box must meet a minimum size (e.g. 5x5 pixels) to prevent random clicks creating tiny invisible boxes
        if (w >= 5 && h >= 5) {
            const newBox = pixelToYolo(l, t, w, h, activeClassIndex);
            annotations.push(newBox);
            selectedBoxIndex = annotations.length - 1;
            renderBoxesList();
            if (elAutosaveToggle.checked) saveAnnotations();
        }
        redraw();
    }
}

function handleWheel(e) {
    if (!isImageLoaded) return;
    e.preventDefault();

    const rect = elCanvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Screen point zoom stays fixed under cursor
    const zoomFactor = 1.1;
    const oldZoom = zoom;

    if (e.deltaY < 0) {
        zoom = Math.min(10.0, zoom * zoomFactor);
    } else {
        zoom = Math.max(0.1, zoom / zoomFactor);
    }

    // Adjust pan coordinates so mouse focus stays fixed
    pan.x = pan.x - (mouseX / oldZoom - mouseX / zoom);
    pan.y = pan.y - (mouseY / oldZoom - mouseY / zoom);

    updateZoomDisplay();
    redraw();
}

// --- Keyboard Event Handler ---
function handleKeyDown(e) {
    // Ignore hotkeys if typing in inputs
    if (document.activeElement.tagName === 'INPUT') return;

    const key = e.key.toLowerCase();

    // Classes numbers quick select (1-9, 0)
    if (key >= '1' && key <= '9') {
        const index = parseInt(key) - 1;
        if (index < classes.length) {
            activeClassIndex = index;
            
            // If a box is selected, update its class id
            if (selectedBoxIndex !== -1) {
                annotations[selectedBoxIndex].class_id = index;
                renderBoxesList();
                redraw();
                if (elAutosaveToggle.checked) saveAnnotations();
            }
            highlightActiveElements();
        }
    } else if (key === '0') {
        if (classes.length >= 10) {
            activeClassIndex = 9;
            if (selectedBoxIndex !== -1) {
                annotations[selectedBoxIndex].class_id = 9;
                renderBoxesList();
                redraw();
                if (elAutosaveToggle.checked) saveAnnotations();
            }
            highlightActiveElements();
        }
    }

    // Save: Ctrl + S
    if (e.ctrlKey && key === 's') {
        e.preventDefault();
        saveAnnotations();
    }

    // Delete / Backspace: Delete active box
    if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedBoxIndex !== -1) {
            deleteAnnotation(selectedBoxIndex);
        }
    }

    // Escape: Deselect current box
    if (e.key === 'Escape') {
        if (selectedBoxIndex !== -1) {
            selectedBoxIndex = -1;
            renderBoxesList();
            redraw();
        }
    }

    // Navigation: A / Left Arrow (Previous), D / Right Arrow (Next)
    if (key === 'a' || e.key === 'ArrowLeft') {
        navigateImages(-1);
    } else if (key === 'd' || e.key === 'ArrowRight') {
        navigateImages(1);
    }

    // Spacebar: Hold down space to temporarily switch to pan mode
    if (e.key === ' ') {
        if (activeTool !== 'pan') {
            setTool('pan');
            // Revert back on release
            const handleSpaceUp = (upEvent) => {
                if (upEvent.key === ' ') {
                    setTool('draw');
                    window.removeEventListener('keyup', handleSpaceUp);
                }
            };
            window.addEventListener('keyup', handleSpaceUp);
        }
    }
}

// Navigate images
function navigateImages(direction) {
    if (images.length === 0 || !currentImage) return;

    const currentIndex = images.findIndex(img => img.name === currentImage);
    let nextIndex = currentIndex + direction;

    if (nextIndex < 0) {
        nextIndex = images.length - 1; // Loop back to end
    } else if (nextIndex >= images.length) {
        nextIndex = 0; // Loop back to start
    }

    selectImage(images[nextIndex].name);
}

// Update Active Image Counter display
function updateImageCounter() {
    const elCounter = document.getElementById('image-counter');
    if (!elCounter) return;

    if (images.length === 0 || !currentImage) {
        elCounter.textContent = "Image 0 of 0";
        return;
    }

    const currentIndex = images.findIndex(img => img.name === currentImage);
    const displayIndex = currentIndex !== -1 ? currentIndex + 1 : 0;
    elCounter.textContent = `Image ${displayIndex} of ${images.length}`;
}

// Finish Annotation (Finalize Dataset with negative samples)
async function finishDataset() {
    const elBtnFinish = document.getElementById('btn-finish');
    if (!elBtnFinish) return;

    const originalText = elBtnFinish.innerHTML;
    elBtnFinish.disabled = true;
    elBtnFinish.innerHTML = `<svg class="spinner" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation: spin 1s linear infinite; margin-right: 6px;"><circle cx="12" cy="12" r="10"></circle><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"></path></svg> Finalizing...`;

    try {
        const response = await fetch('/api/finish_dataset', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        });
        const data = await response.json();

        if (response.ok && data.success) {
            alert(`Annotation phase complete!\nDataset finalized successfully. Copied ${data.copied} unannotated images as negative background samples.`);
        } else {
            alert(`Error finalizing dataset: ${data.error || 'Unknown error'}`);
        }
    } catch (err) {
        alert(`Connection error while finalizing dataset: ${err.message}`);
    } finally {
        elBtnFinish.disabled = false;
        elBtnFinish.innerHTML = originalText;
    }
}
