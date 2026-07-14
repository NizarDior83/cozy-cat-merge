// ===================================================================test
// COZY CAT MERGE — game.js
// Full version with:
//   • Recipe unlock system (kitchen levels)
//   • 5 fish species in the minigame
//   • Cats scattered naturally across the treehouse floor
// ===================================================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const coinElement = document.getElementById('coin-count');
const spawnBtn = document.getElementById('spawn-btn');
const serveBtn = document.getElementById('serve-btn');

const btnTreehouse = document.getElementById('nav-treehouse');
const btnKitchen = document.getElementById('nav-kitchen');
const btnMinigame = document.getElementById('nav-minigame');

// --- GAME STATE ---
let coins = parseInt(localStorage.getItem('catGameCoins')) || 100;
let currentScene = 'kitchen';
let items = [];
let draggingItem = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

// Feeding system
let inventory = [];
let selectedMealIndex = -1;
let hearts = [];

// Recipe unlocks
let unlockedLevels = JSON.parse(localStorage.getItem('catGameUnlocks') || '[1]');
let unlockPopup = null;

// Fishing minigame
let fish = [];
let fishingScore = 0;
let fishingTimer = 0;
let fishingActive = false;

coinElement.innerText = coins;

// --- ASSET LOADING ---
function loadImage(src) {
    const img = new Image();
    img.onload = () => console.log('✅ LOADED:', src, img.naturalWidth + 'x' + img.naturalHeight);
    img.onerror = () => console.error('❌ FAILED:', src);
    img.src = src;
    return img;
}

const bgKitchen = loadImage('assets/images/bg_kitchen.png');
const bgTreehouse = loadImage('assets/images/bg_treehouse.png');
const bgMinigame = loadImage('assets/images/bg_minigame.png');

// Cats — bigger, moved up, spread out so they don't overlap the meals panel
const cats = [
    { name: "Latte",   img: loadImage('assets/images/latte.png'),   x:  35, y: 250, size: 100, color: "#ff9f43", hunger: 40, prefers: 2, bobOffset: 0   },
    { name: "Blossom", img: loadImage('assets/images/blossom.png'), x: 215, y: 240, size:  95, color: "#ff9ff3", hunger: 60, prefers: 3, bobOffset: 1.2 },
    { name: "Barnabe", img: loadImage('assets/images/barnabe.png'), x:  45, y: 320, size: 115, color: "#222f3e", hunger: 80, prefers: 4, bobOffset: 2.4 },
    { name: "Luna",    img: loadImage('assets/images/luna.png'),    x: 210, y: 325, size: 110, color: "#5f27cd", hunger: 30, prefers: 5, bobOffset: 3.6 }
];

const itemLevels = [
    { level: 1, name: "Milk",        emoji: "🥛", color: "#f1f2f6" },
    { level: 2, name: "Cheese",      emoji: "🧀", color: "#eccc68" },
    { level: 3, name: "Pancake",     emoji: "🥞", color: "#ffa502" },
    { level: 4, name: "Cake",        emoji: "🍰", color: "#ff4757" },
    { level: 5, name: "Magic Feast", emoji: "✨", color: "#9b59b6" }
];

const mealPower = {
    1: { restores: 20, reward: 5 },
    2: { restores: 35, reward: 12 },
    3: { restores: 55, reward: 25 },
    4: { restores: 80, reward: 50 },
    5: { restores: 100, reward: 100 }
};

const MIN_SERVE_LEVEL = 3;
const MAX_INVENTORY = 3;

// --- BOARD SETUP ---
const gridSize = 80;
const cols = 4;
const rows = 5;
const offsetX = (canvas.width - (cols * gridSize)) / 2;
const offsetY = 130;

// ===================================================================
// SAVE / LOAD
// ===================================================================

function saveGame() {
    localStorage.setItem('catGameCoins', coins);
    localStorage.setItem('catGameBoard', JSON.stringify(
        items.map(i => ({ level: i.level, col: i.col, row: i.row }))
    ));
    localStorage.setItem('catGameInventory', JSON.stringify(inventory));
    localStorage.setItem('catGameHunger', JSON.stringify(cats.map(c => c.hunger)));
    localStorage.setItem('catGameUnlocks', JSON.stringify(unlockedLevels));
    localStorage.setItem('catGameLastSave', Date.now());
}

function loadGame() {
    const rawBoard = localStorage.getItem('catGameBoard');
    if (rawBoard) {
        try {
            const data = JSON.parse(rawBoard);
            items = data.map(d => ({
                level: d.level, col: d.col, row: d.row,
                x: offsetX + (d.col * gridSize),
                y: offsetY + (d.row * gridSize)
            }));
        } catch (e) { items = []; }
    }

    const rawInv = localStorage.getItem('catGameInventory');
    if (rawInv) {
        try { inventory = JSON.parse(rawInv); } catch (e) { inventory = []; }
    }

    const rawHunger = localStorage.getItem('catGameHunger');
    if (rawHunger) {
        try {
            const savedHunger = JSON.parse(rawHunger);
            savedHunger.forEach((h, i) => { if (cats[i]) cats[i].hunger = h; });
        } catch (e) {}
    }
    const lastSave = parseInt(localStorage.getItem('catGameLastSave')) || Date.now();
    const secondsAway = (Date.now() - lastSave) / 1000;
    const hungerGained = Math.min(100, secondsAway / 10);
    cats.forEach(c => { c.hunger = Math.min(100, c.hunger + hungerGained); });
}

loadGame();

function addCoins(amount) {
    coins += amount;
    coinElement.innerText = coins;
    saveGame();
}

// ===================================================================
// MERGE LOGIC & RECIPE UNLOCKS
// ===================================================================

function checkUnlock(level) {
    if (!unlockedLevels.includes(level)) {
        unlockedLevels.push(level);
        unlockedLevels.sort((a, b) => a - b);
        unlockPopup = { level, life: 3.0 };
        saveGame();
    }
}

function snapToGrid(item) {
    let col = Math.max(0, Math.min(Math.round((item.x - offsetX) / gridSize), cols - 1));
    let row = Math.max(0, Math.min(Math.round((item.y - offsetY) / gridSize), rows - 1));
    item.x = offsetX + (col * gridSize);
    item.y = offsetY + (row * gridSize);
    item.col = col; item.row = row;
}

function getItemAtCell(col, row) {
    return items.find(i => i.col === col && i.row === row);
}

function spawnItem() {
    if (coins < 10 || currentScene !== 'kitchen') return;
    let empty = [];
    for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++)
            if (!getItemAtCell(c, r)) empty.push({ c, r });
    if (empty.length === 0) return;
    addCoins(-10);
    const cell = empty[Math.floor(Math.random() * empty.length)];
    items.push({
        level: 1, col: cell.c, row: cell.r,
        x: offsetX + (cell.c * gridSize),
        y: offsetY + (cell.r * gridSize)
    });
    saveGame();
    updateServeButton();
}

function prepareMeal() {
    if (currentScene !== 'kitchen') return;
    if (inventory.length >= MAX_INVENTORY) return;
    const eligible = items
        .filter(i => i.level >= MIN_SERVE_LEVEL)
        .sort((a, b) => b.level - a.level);
    if (eligible.length === 0) return;
    const best = eligible[0];
    inventory.push({ level: best.level });
    items = items.filter(i => i !== best);
    saveGame();
    updateServeButton();
}

function updateServeButton() {
    const hasEligible = items.some(i => i.level >= MIN_SERVE_LEVEL);
    const hasSpace = inventory.length < MAX_INVENTORY;
    serveBtn.disabled = !(hasEligible && hasSpace);
}

// ===================================================================
// INPUT
// ===================================================================

function handleStart(x, y) {
    if (currentScene === 'kitchen') {
        for (let i = items.length - 1; i >= 0; i--) {
            let item = items[i];
            if (x > item.x && x < item.x + gridSize && y > item.y && y < item.y + gridSize) {
                draggingItem = item;
                dragOffsetX = x - item.x;
                dragOffsetY = y - item.y;
                items.splice(i, 1);
                items.push(item);
                break;
            }
        }
    } else if (currentScene === 'treehouse') {
        handleTreehouseTap(x, y);
    } else if (currentScene === 'minigame') {
        handleFishingTap(x, y);
    }
}

function handleMove(x, y) {
    if (draggingItem) {
        draggingItem.x = x - dragOffsetX;
        draggingItem.y = y - dragOffsetY;
    }
}

function handleEnd() {
    if (draggingItem) {
        let oldCol = draggingItem.col, oldRow = draggingItem.row;
        snapToGrid(draggingItem);
        let target = getItemAtCell(draggingItem.col, draggingItem.row);
        if (target && target !== draggingItem) {
            if (target.level === draggingItem.level && target.level < itemLevels.length) {
                target.level++;
                addCoins(target.level * 5);
                checkUnlock(target.level);
                items = items.filter(i => i !== draggingItem);
            } else {
                draggingItem.x = offsetX + (oldCol * gridSize);
                draggingItem.y = offsetY + (oldRow * gridSize);
                draggingItem.col = oldCol; draggingItem.row = oldRow;
            }
        }
        draggingItem = null;
        saveGame();
        updateServeButton();
    }
}

canvas.addEventListener('touchstart', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    handleStart(e.touches[0].clientX - r.left, e.touches[0].clientY - r.top);
}, { passive: false });
canvas.addEventListener('touchmove', e => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    handleMove(e.touches[0].clientX - r.left, e.touches[0].clientY - r.top);
}, { passive: false });
canvas.addEventListener('touchend', e => { e.preventDefault(); handleEnd(); });
canvas.addEventListener('mousedown', e => handleStart(e.offsetX, e.offsetY));
canvas.addEventListener('mousemove', e => handleMove(e.offsetX, e.offsetY));
canvas.addEventListener('mouseup', handleEnd);

spawnBtn.addEventListener('click', spawnItem);
serveBtn.addEventListener('click', prepareMeal);

// ===================================================================
// TREEHOUSE — feeding logic
// ===================================================================

// MEALS panel — taller, with the "MEALS READY" label sitting ABOVE the slots
const invBar = {
    y: 485,          // top of the meal slots
    slotW: 80,
    slotH: 60,
    gap: 10,
    panelTop: 452,   // top of the whole panel
    panelH: 103,     // panel height (was 76)
    labelY: 462      // baseline for "MEALS READY" label
};

function invSlotX(index) {
    const totalW = MAX_INVENTORY * invBar.slotW + (MAX_INVENTORY - 1) * invBar.gap;
    const startX = (canvas.width - totalW) / 2;
    return startX + index * (invBar.slotW + invBar.gap);
}

function handleTreehouseTap(x, y) {
    for (let i = 0; i < MAX_INVENTORY; i++) {
        const sx = invSlotX(i);
        if (x >= sx && x <= sx + invBar.slotW &&
            y >= invBar.y && y <= invBar.y + invBar.slotH) {
            if (i < inventory.length) {
                selectedMealIndex = (selectedMealIndex === i) ? -1 : i;
            }
            return;
        }
    }
    for (let cat of cats) {
        if (x >= cat.x && x <= cat.x + cat.size && y >= cat.y && y <= cat.y + cat.size) {
            if (selectedMealIndex >= 0 && selectedMealIndex < inventory.length) {
                feedCat(cat, selectedMealIndex);
            }
            return;
        }
    }
}

function feedCat(cat, mealIdx) {
    const meal = inventory[mealIdx];
    const power = mealPower[meal.level];
    cat.hunger = Math.max(0, cat.hunger - power.restores);
    const preferred = (meal.level === cat.prefers);
    const reward = power.reward * (preferred ? 2 : 1);
    addCoins(reward);
    inventory.splice(mealIdx, 1);
    selectedMealIndex = -1;
    for (let i = 0; i < (preferred ? 6 : 3); i++) {
        hearts.push({
            x: cat.x + cat.size / 2 + (Math.random() - 0.5) * 30,
            y: cat.y + 20,
            vy: -1 - Math.random(),
            life: 1.5,
            preferred
        });
    }
    saveGame();
}

function updateTreehouse(dt) {
    cats.forEach(c => {
        c.hunger = Math.min(100, c.hunger + dt * 0.1);
        c.bobOffset += dt;
    });
    hearts.forEach(h => {
        h.y += h.vy;
        h.life -= dt;
    });
    hearts = hearts.filter(h => h.life > 0);
}

// ===================================================================
// FISHING MINIGAME
// ===================================================================

const pond = { x: 30, y: 200, w: 300, h: 280 };

const fishTypes = [
    { name: "Bluegill",   color: "#48dbfb", accent: "#0abde3", size: 22, speed: 1.2, reward: 1,  weight: 40, pattern: "solid" },
    { name: "Goldie",     color: "#feca57", accent: "#ff9f43", size: 28, speed: 1.5, reward: 3,  weight: 25, pattern: "stripes" },
    { name: "Coral",      color: "#ff6b6b", accent: "#ee5a52", size: 32, speed: 1.8, reward: 5,  weight: 18, pattern: "spots" },
    { name: "Blossomfin", color: "#ff9ff3", accent: "#f368e0", size: 26, speed: 2.5, reward: 8,  weight: 12, pattern: "gradient" },
    { name: "Moonfish",   color: "#c8b6ff", accent: "#ffd700", size: 45, speed: 0.6, reward: 20, weight: 5,  pattern: "shimmer" }
];

function pickFishType() {
    const total = fishTypes.reduce((s, f) => s + f.weight, 0);
    let roll = Math.random() * total;
    for (const type of fishTypes) {
        roll -= type.weight;
        if (roll <= 0) return type;
    }
    return fishTypes[0];
}

function startFishingRound() {
    fish = []; fishingScore = 0; fishingTimer = 30; fishingActive = true;
    for (let i = 0; i < 5; i++) spawnFish();
}

function spawnFish() {
    const type = pickFishType();
    const dir = Math.random() < 0.5 ? 1 : -1;
    fish.push({
        type,
        x: dir === 1 ? pond.x - type.size : pond.x + pond.w + type.size,
        y: pond.y + 30 + Math.random() * (pond.h - 60),
        speed: type.speed * dir,
        wobble: Math.random() * Math.PI * 2
    });
}

function updateFishing(dt) {
    if (!fishingActive) return;
    fishingTimer -= dt;
    if (fishingTimer <= 0) {
        fishingActive = false;
        addCoins(fishingScore);
        return;
    }
    fish.forEach(f => { f.x += f.speed; f.wobble += 0.05; f.y += Math.sin(f.wobble) * 0.4; });
    fish = fish.filter(f => f.x > pond.x - 60 && f.x < pond.x + pond.w + 60);
    while (fish.length < 5) spawnFish();
}

function handleFishingTap(x, y) {
    if (!fishingActive) { startFishingRound(); return; }
    for (let i = fish.length - 1; i >= 0; i--) {
        const f = fish[i];
        if (Math.hypot(x - f.x, y - f.y) < f.type.size) {
            fishingScore += f.type.reward;
            fish.splice(i, 1); spawnFish(); break;
        }
    }
}

// ===================================================================
// SCENE NAVIGATION
// ===================================================================

function setScene(scene) {
    currentScene = scene;
    btnTreehouse.classList.toggle('active', scene === 'treehouse');
    btnKitchen.classList.toggle('active',   scene === 'kitchen');
    btnMinigame.classList.toggle('active',  scene === 'minigame');
    spawnBtn.style.display = (scene === 'kitchen') ? 'block' : 'none';
    serveBtn.style.display = (scene === 'kitchen') ? 'block' : 'none';
    if (scene === 'kitchen') updateServeButton();
    if (scene === 'minigame') startFishingRound(); else fishingActive = false;
    if (scene !== 'treehouse') selectedMealIndex = -1;
}
btnTreehouse.addEventListener('click', () => setScene('treehouse'));
btnKitchen.addEventListener('click',   () => setScene('kitchen'));
btnMinigame.addEventListener('click',  () => setScene('minigame'));

// ===================================================================
// RENDERING
// ===================================================================

function drawBackground(img, fallback) {
    if (img.complete && img.naturalWidth !== 0) {
        const sh = img.naturalHeight;
        const sw = img.naturalHeight * (canvas.width / canvas.height);
        const sx = (img.naturalWidth - sw) / 2;
        ctx.drawImage(img, sx, 0, sw, sh, 0, 0, canvas.width, canvas.height);
    } else {
        ctx.fillStyle = fallback;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

function drawRecipeLegend() {
    const legendY = 90;
    const iconSize = 30;
    const gap = 6;
    const totalW = itemLevels.length * iconSize + (itemLevels.length - 1) * gap;
    const startX = (canvas.width - totalW) / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.roundRect(startX - 10, legendY - 6, totalW + 20, iconSize + 12, 20);
    ctx.fill();

    itemLevels.forEach((item, i) => {
        const iconX = startX + i * (iconSize + gap);
        const unlocked = unlockedLevels.includes(item.level);

        ctx.fillStyle = unlocked ? item.color : 'rgba(255,255,255,0.15)';
        ctx.beginPath();
        ctx.arc(iconX + iconSize / 2, legendY + iconSize / 2, iconSize / 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = '18px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = unlocked ? '#000' : 'rgba(255,255,255,0.5)';
        ctx.fillText(unlocked ? item.emoji : '🔒', iconX + iconSize / 2, legendY + iconSize / 2);
    });
}

function drawKitchen() {
    drawBackground(bgKitchen, '#ecf0f1');
    ctx.strokeStyle = '#d2b48c'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
    for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
            const gx = offsetX + c * gridSize, gy = offsetY + r * gridSize;
            ctx.fillStyle = 'rgba(253, 245, 230, 0.6)';
            ctx.fillRect(gx + 2, gy + 2, gridSize - 4, gridSize - 4);
            ctx.strokeRect(gx, gy, gridSize, gridSize);
        }
    }
    items.forEach(item => {
        const d = itemLevels[item.level - 1];
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.roundRect(item.x + 5, item.y + 5, gridSize - 10, gridSize - 10, 10);
        ctx.fill();
        if (item.level >= MIN_SERVE_LEVEL) {
            ctx.fillStyle = 'rgba(255, 235, 100, 0.8)';
            ctx.font = '16px Arial';
            ctx.textAlign = 'left';
            ctx.fillText('✨', item.x + 8, item.y + 22);
        }
        ctx.font = "40px Arial";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = '#000';
        ctx.fillText(d.emoji, item.x + gridSize / 2, item.y + gridSize / 2);
    });
    drawRecipeLegend();
}

function drawUnlockPopup(dt) {
    if (!unlockPopup) return;
    unlockPopup.life -= dt;
    if (unlockPopup.life <= 0) { unlockPopup = null; return; }

    const item = itemLevels[unlockPopup.level - 1];
    const alpha = Math.min(1, unlockPopup.life);
    const scale = unlockPopup.life > 2.5
        ? (3 - unlockPopup.life) * 2
        : 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cx = canvas.width / 2, cy = canvas.height / 2;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.fillStyle = '#fff5e1';
    ctx.strokeStyle = '#feca57';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(-140, -100, 280, 200, 20);
    ctx.fill(); ctx.stroke();

    ctx.fillStyle = '#8b6f4f';
    ctx.font = 'bold 20px Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🔓 NEW RECIPE!', 0, -60);

    ctx.font = '60px Arial';
    ctx.fillText(item.emoji, 0, 0);

    ctx.fillStyle = '#333';
    ctx.font = 'bold 22px Arial';
    ctx.fillText(item.name, 0, 55);

    ctx.font = 'italic 12px Arial';
    ctx.fillStyle = '#8b6f4f';
    ctx.fillText('Merge to discover more', 0, 78);

    ctx.restore();
}

function drawHungerIndicator(cat) {
    const barX = cat.x, barY = cat.y - 14, barW = cat.size, barH = 6;
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(barX, barY, barW, barH);
    const fillW = (cat.hunger / 100) * barW;
    let color = '#2ecc71';
    if (cat.hunger > 40) color = '#f1c40f';
    if (cat.hunger > 70) color = '#e74c3c';
    ctx.fillStyle = color;
    ctx.fillRect(barX, barY, fillW, barH);

    let mood = '😻';
    if (cat.hunger > 40) mood = '😺';
    if (cat.hunger > 70) mood = '😿';
    ctx.font = '22px Arial';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(mood, cat.x + cat.size / 2, cat.y - 30);
}

function drawInventoryBar() {
    // Panel — taller, so the label has its own row above the slots
    ctx.fillStyle = 'rgba(255, 253, 245, 0.9)';
    ctx.beginPath();
    ctx.roundRect(10, invBar.panelTop, canvas.width - 20, invBar.panelH, 14);
    ctx.fill();

    // Label sits in the top row of the panel, above the slots
    if (selectedMealIndex >= 0) {
        ctx.fillStyle = '#8b6f4f';
        ctx.font = 'italic bold 13px Arial';
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.fillText('Tap a cat to feed them', canvas.width / 2, invBar.labelY);
    } else {
        ctx.fillStyle = '#8b6f4f';
        ctx.font = 'bold 13px Arial';
        ctx.textAlign = 'left'; ctx.textBaseline = 'top';
        ctx.fillText('MEALS READY', 22, invBar.labelY);
    }

    for (let i = 0; i < MAX_INVENTORY; i++) {
        const sx = invSlotX(i);
        const meal = inventory[i];
        const selected = (i === selectedMealIndex);

        ctx.fillStyle = meal ? '#fff5e1' : 'rgba(0,0,0,0.06)';
        ctx.strokeStyle = selected ? '#feca57' : '#d2b48c';
        ctx.lineWidth = selected ? 4 : 2;
        ctx.beginPath();
        ctx.roundRect(sx, invBar.y, invBar.slotW, invBar.slotH, 10);
        ctx.fill(); ctx.stroke();

        if (meal) {
            const d = itemLevels[meal.level - 1];
            ctx.font = '32px Arial';
            ctx.fillStyle = '#000';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(d.emoji, sx + invBar.slotW / 2, invBar.y + invBar.slotH / 2);
        }
    }
}

function drawTreehouse() {
    drawBackground(bgTreehouse, '#a8e6cf');

    cats.forEach(cat => {
        const bob = Math.sin(cat.bobOffset) * 3;
        const drawY = cat.y + bob;
        if (cat.img.complete && cat.img.naturalWidth !== 0) {
            ctx.drawImage(cat.img, cat.x, drawY, cat.size, cat.size);
        } else {
            ctx.fillStyle = cat.color;
            ctx.beginPath();
            ctx.arc(cat.x + cat.size / 2, drawY + cat.size / 2, cat.size / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        drawHungerIndicator({ ...cat, y: drawY });
    });

    hearts.forEach(h => {
        ctx.globalAlpha = Math.max(0, h.life / 1.5);
        ctx.font = h.preferred ? '28px Arial' : '20px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(h.preferred ? '💖' : '❤️', h.x, h.y);
        ctx.globalAlpha = 1;
    });

    drawInventoryBar();
}

function drawMinigame() {
    drawBackground(bgMinigame, '#81ecec');
    ctx.fillStyle = 'rgba(72, 219, 251, 0.25)';
    ctx.beginPath();
    ctx.roundRect(pond.x, pond.y, pond.w, pond.h, 20);
    ctx.fill();

    fish.forEach(f => {
        const t = f.type;
        const s = t.size;
        const tailDir = f.speed > 0 ? -1 : 1;

        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y, s, s * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = t.accent;
        if (t.pattern === "stripes") {
            for (let i = -1; i <= 1; i++) {
                ctx.fillRect(f.x + i * s * 0.4 - 2, f.y - s * 0.5, 4, s);
            }
        } else if (t.pattern === "spots") {
            ctx.beginPath();
            ctx.arc(f.x - s * 0.3, f.y - 4, 4, 0, Math.PI * 2);
            ctx.arc(f.x + s * 0.2, f.y + 5, 3, 0, Math.PI * 2);
            ctx.arc(f.x - s * 0.1, f.y + 8, 3, 0, Math.PI * 2);
            ctx.fill();
        } else if (t.pattern === "gradient") {
            const grad = ctx.createLinearGradient(f.x - s, f.y, f.x + s, f.y);
            grad.addColorStop(0, t.color);
            grad.addColorStop(1, t.accent);
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.ellipse(f.x, f.y, s, s * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
        } else if (t.pattern === "shimmer") {
            ctx.strokeStyle = t.accent;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.ellipse(f.x, f.y, s + 3, s * 0.6 + 3, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.font = '14px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('✨', f.x + s * 0.5, f.y - s * 0.3);
        }

        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.moveTo(f.x + tailDir * s, f.y);
        ctx.lineTo(f.x + tailDir * (s + 12), f.y - s * 0.5);
        ctx.lineTo(f.x + tailDir * (s + 12), f.y + s * 0.5);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(f.x - tailDir * s * 0.5, f.y - 3, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#000';
        ctx.beginPath();
        ctx.arc(f.x - tailDir * s * 0.5, f.y - 3, 2, 0, Math.PI * 2);
        ctx.fill();
    });

    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath();
    ctx.roundRect(20, 90, canvas.width - 40, 50, 12);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`⏱ ${Math.max(0, Math.ceil(fishingTimer))}s`, 35, 115);
    ctx.textAlign = 'right';
    ctx.fillText(`🐟 ${fishingScore}`, canvas.width - 35, 115);

    if (!fishingActive) {
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.font = 'bold 28px Arial';
        ctx.fillText('Round over!', canvas.width / 2, canvas.height / 2 - 40);
        ctx.font = '20px Arial';
        ctx.fillText(`You earned ${fishingScore} 🪙`, canvas.width / 2, canvas.height / 2);
        ctx.font = '16px Arial';
        ctx.fillText('Tap anywhere to fish again', canvas.width / 2, canvas.height / 2 + 40);
    }
}

// ===================================================================
// MAIN LOOP
// ===================================================================

let lastTime = performance.now();
function draw(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (currentScene === 'kitchen') {
        drawKitchen();
        drawUnlockPopup(dt);
    } else if (currentScene === 'treehouse') {
        updateTreehouse(dt);
        drawTreehouse();
    } else if (currentScene === 'minigame') {
        updateFishing(dt);
        drawMinigame();
    }
    requestAnimationFrame(draw);
}

updateServeButton();
requestAnimationFrame(draw);