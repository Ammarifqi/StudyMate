// ==================================
// STUDYMATE FLASHCARDS
// Spaced review with five boxes (Leitner system):
//   a card you know moves up a box and comes back later,
//   a card you miss goes back to box 1 and comes back today.
// The first part has no page code, so it can be tested with Node.
// ==================================

const FLASHCARD_STORAGE_KEY = "studymate_flashcards";
const FLASHCARD_MAX_CARDS = 500;
const FLASHCARD_MAX_FRONT = 200;
const FLASHCARD_MAX_BACK = 500;
const MASTERED_BOX = 5;
// Days until a card is due again, by the box it moves INTO (box 1 = today).
const BOX_INTERVAL_DAYS = { 1: 0, 2: 1, 3: 3, 4: 7, 5: 14 };

function cardDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
}

function addDaysToDate(dateString, days) {
    const date = new Date(`${dateString}T00:00:00`);
    date.setDate(date.getDate() + days);
    return cardDateString(date);
}

function cleanCardText(value, maxLength) {
    return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function makeCard(front, back, today, source = "manual") {
    const cleanFront = cleanCardText(front, FLASHCARD_MAX_FRONT);
    const cleanBack = cleanCardText(back, FLASHCARD_MAX_BACK);
    if (!cleanFront || !cleanBack) return null;
    return {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        front: cleanFront,
        back: cleanBack,
        box: 1,
        due: today,
        reviews: 0,
        correct: 0,
        source: cleanCardText(source, 60) || "manual",
    };
}

// Keep only valid cards from saved data. Never throws.
function sanitizeCards(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const cards = [];
    for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const front = cleanCardText(item.front, FLASHCARD_MAX_FRONT);
        const back = cleanCardText(item.back, FLASHCARD_MAX_BACK);
        const id = typeof item.id === "string" && item.id ? item.id : "";
        if (!front || !back || !id || seen.has(id)) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(item.due))) continue;
        const box = Math.min(MASTERED_BOX, Math.max(1, Math.floor(Number(item.box)) || 1));
        seen.add(id);
        cards.push({
            id, front, back, box,
            due: String(item.due),
            reviews: Math.max(0, Math.floor(Number(item.reviews)) || 0),
            correct: Math.max(0, Math.floor(Number(item.correct)) || 0),
            source: cleanCardText(item.source, 60) || "manual",
        });
        if (cards.length >= FLASHCARD_MAX_CARDS) break;
    }
    return cards;
}

function dueCards(cards, today) {
    return cards
        .filter(card => card.due <= today)
        .sort((a, b) => a.box - b.box || a.due.localeCompare(b.due));
}

// Returns an updated copy of the card after one review.
function reviewCard(card, knewIt, today) {
    const box = knewIt ? Math.min(MASTERED_BOX, card.box + 1) : 1;
    return {
        ...card,
        box,
        due: addDaysToDate(today, BOX_INTERVAL_DAYS[box]),
        reviews: card.reviews + 1,
        correct: card.correct + (knewIt ? 1 : 0),
    };
}

function cardKey(front) {
    return cleanCardText(front, FLASHCARD_MAX_FRONT).toLowerCase();
}

const NOTE_HEADINGS = new Set([
    "TOPIC", "KEY IDEAS", "DEFINITIONS", "EXAMPLES", "REVIEW QUESTIONS", "SUMMARY", "NOTES",
]);

// Finds question/answer pairs in study notes.
// Understands:  "Term: meaning"   and   "Q: question" + "A: answer" (same or next line).
// Lines that are only headings or questions without an answer are skipped.
function parseCardsFromNotes(text) {
    const lines = String(text || "")
        .split(/\r?\n/)
        .map(line => line.replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, "").trim())
        .filter(Boolean);
    const pairs = [];

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        const sameLineQA = line.match(/^Q\s*[:.]\s*(.+?)\s+A\s*[:.]\s*(.+)$/i);
        if (sameLineQA) {
            pairs.push({ front: sameLineQA[1], back: sameLineQA[2] });
            continue;
        }

        const question = line.match(/^Q\s*[:.]\s*(.+)$/i);
        if (question) {
            const next = lines[i + 1] || "";
            const answer = next.match(/^A\s*[:.]\s*(.+)$/i);
            if (answer) {
                pairs.push({ front: question[1], back: answer[1] });
                i++;
            }
            continue;
        }

        const definition = line.match(/^([^:?]{2,60}):\s+(.{3,})$/);
        if (definition) {
            const term = definition[1].trim();
            const isHeading = NOTE_HEADINGS.has(term.toUpperCase()) ||
                (term === term.toUpperCase() && /[A-Z]/.test(term) && term.length > 3);
            if (!isHeading && !/^A\s*$/i.test(term)) {
                pairs.push({ front: term, back: definition[2] });
            }
        }
    }
    return pairs;
}

// Adds new cards from notes, skipping ones whose front text already exists.
function addCardsFromNotes(cards, notes, today) {
    const existing = new Set(cards.map(card => cardKey(card.front)));
    const added = [];
    let skipped = 0;
    for (const note of notes) {
        for (const pair of parseCardsFromNotes(note.text)) {
            const key = cardKey(pair.front);
            if (!key || existing.has(key)) {
                skipped++;
                continue;
            }
            if (cards.length + added.length >= FLASHCARD_MAX_CARDS) {
                return { added, skipped, full: true };
            }
            const card = makeCard(pair.front, pair.back, today, note.title);
            if (!card) continue;
            existing.add(key);
            added.push(card);
        }
    }
    return { added, skipped, full: false };
}

function flashcardsToCsv(cards) {
    const guard = value => /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    const rows = [
        ["Front", "Back", "Box", "Due"],
        ...cards.map(card => [guard(card.front), guard(card.back), card.box, card.due]),
    ];
    return rows
        .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(","))
        .join("\r\n");
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        BOX_INTERVAL_DAYS, MASTERED_BOX, FLASHCARD_MAX_CARDS,
        addDaysToDate, makeCard, sanitizeCards, dueCards, reviewCard,
        parseCardsFromNotes, addCardsFromNotes, flashcardsToCsv,
    };
}

// ==================================
// PAGE CODE (runs only in the browser)
// ==================================

if (typeof document !== "undefined" && document.getElementById("flashcards")) {
    (function setupFlashcardsPage() {
        const el = id => document.getElementById(id);
        const todayString = () => cardDateString(new Date());
        const escape = value => String(value).replace(/[&<>"']/g, char => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
        })[char]);

        let cards = [];
        try {
            cards = sanitizeCards(JSON.parse(localStorage.getItem(FLASHCARD_STORAGE_KEY) || "[]"));
        } catch {
            cards = [];
        }

        // Current review session: queue of card ids, position, results.
        let session = null;
        let revealed = false;

        function setStatus(message) {
            el("flashcardStatus").textContent = message;
        }

        function saveCards() {
            try {
                localStorage.setItem(FLASHCARD_STORAGE_KEY, JSON.stringify(cards));
                return true;
            } catch {
                setStatus("Could not save your cards in this browser. Storage may be full or blocked.");
                return false;
            }
        }

        function renderStats() {
            const today = todayString();
            el("cardsDue").textContent = String(dueCards(cards, today).length);
            el("cardsTotal").textContent = String(cards.length);
            el("cardsMastered").textContent = String(cards.filter(card => card.box === MASTERED_BOX).length);
        }

        function renderStudy() {
            const area = el("flashcardStudy");
            const today = todayString();

            if (!session) {
                const due = dueCards(cards, today).length;
                if (cards.length === 0) {
                    area.innerHTML = '<p class="empty-state">No cards yet. Add one below, or make cards from your lecture notes.</p>';
                } else if (due === 0) {
                    area.innerHTML = '<p class="flashcard-message">All caught up. No cards are due today.</p>';
                } else {
                    area.innerHTML =
                        `<p class="flashcard-message">${due} ${due === 1 ? "card is" : "cards are"} due today.</p>` +
                        '<button class="primary-btn" type="button" id="startReview">Start review</button>';
                }
                return;
            }

            if (session.position >= session.queue.length) {
                const percent = session.total ? Math.round(session.correct / session.total * 100) : 0;
                area.innerHTML =
                    '<p class="flashcard-message"><strong>Session complete.</strong> ' +
                    `You knew ${session.correct} of ${session.total} answers (${percent}%).</p>` +
                    '<button class="secondary-btn" type="button" id="endReview">Done</button>';
                return;
            }

            const card = cards.find(item => item.id === session.queue[session.position]);
            if (!card) {
                session.position++;
                renderStudy();
                return;
            }
            const shown = session.position + 1;
            area.innerHTML =
                `<p class="flashcard-progress">Card ${shown} of ${session.queue.length} · Box ${card.box}</p>` +
                `<div class="flashcard-face" aria-live="polite"><p class="flashcard-label">Question</p>` +
                `<p class="flashcard-text">${escape(card.front)}</p>` +
                (revealed
                    ? `<p class="flashcard-label">Answer</p><p class="flashcard-text flashcard-answer">${escape(card.back)}</p>`
                    : "") +
                "</div>" +
                (revealed
                    ? '<div class="flashcard-buttons">' +
                      '<button class="secondary-btn" type="button" id="cardMissed">Missed it</button>' +
                      '<button class="primary-btn" type="button" id="cardKnew">I knew it</button></div>'
                    : '<div class="flashcard-buttons"><button class="primary-btn" type="button" id="showAnswer">Show answer</button></div>');
        }

        function renderList() {
            const list = el("flashcardList");
            if (cards.length === 0) {
                list.innerHTML = "";
                return;
            }
            list.innerHTML = [...cards]
                .sort((a, b) => a.due.localeCompare(b.due) || a.box - b.box)
                .map(card => `
                    <article class="flashcard-row">
                      <div>
                        <h3>${escape(card.front)}</h3>
                        <p>${escape(card.back)}</p>
                        <p class="flashcard-meta">Box ${card.box} of ${MASTERED_BOX} · due ${escape(card.due)} · ${escape(card.source)}</p>
                      </div>
                      <button class="delete-btn" type="button" data-card-delete="${escape(card.id)}"
                        aria-label="Delete card: ${escape(card.front)}">×</button>
                    </article>`)
                .join("");
        }

        function renderAll() {
            renderStats();
            renderStudy();
            renderList();
        }

        function focusAfterRender(id) {
            const target = el(id);
            if (target) target.focus();
        }

        el("flashcardStudy").addEventListener("click", event => {
            if (!(event.target instanceof Element)) return;
            const id = event.target.id;
            const today = todayString();

            if (id === "startReview") {
                const queue = dueCards(cards, today).map(card => card.id);
                if (queue.length === 0) return;
                session = { queue, position: 0, total: 0, correct: 0, requeued: new Set() };
                revealed = false;
                setStatus("");
                renderStudy();
                focusAfterRender("showAnswer");
            } else if (id === "showAnswer") {
                revealed = true;
                renderStudy();
                focusAfterRender("cardKnew");
            } else if (id === "cardKnew" || id === "cardMissed") {
                const knew = id === "cardKnew";
                const cardId = session.queue[session.position];
                const index = cards.findIndex(item => item.id === cardId);
                if (index >= 0) {
                    cards[index] = reviewCard(cards[index], knew, today);
                    session.total++;
                    if (knew) session.correct++;
                    // A missed card comes back once more at the end of this session.
                    if (!knew && !session.requeued.has(cardId)) {
                        session.requeued.add(cardId);
                        session.queue.push(cardId);
                    }
                    saveCards();
                }
                session.position++;
                revealed = false;
                renderAll();
                focusAfterRender(session.position >= session.queue.length ? "endReview" : "showAnswer");
            } else if (id === "endReview") {
                session = null;
                revealed = false;
                renderAll();
                focusAfterRender("startReview");
            }
        });

        el("flashcardForm").addEventListener("submit", event => {
            event.preventDefault();
            if (cards.length >= FLASHCARD_MAX_CARDS) {
                setStatus(`You have reached the limit of ${FLASHCARD_MAX_CARDS} cards. Delete some to add more.`);
                return;
            }
            const card = makeCard(el("cardFront").value, el("cardBack").value, todayString());
            if (!card) {
                setStatus("Write both a question and an answer.");
                return;
            }
            const duplicate = cards.some(item => cardKey(item.front) === cardKey(card.front));
            if (duplicate) {
                setStatus("You already have a card with that question.");
                return;
            }
            cards.push(card);
            if (saveCards()) setStatus("Card added.");
            el("flashcardForm").reset();
            el("cardFront").focus();
            renderAll();
        });

        el("cardsFromNotes").addEventListener("click", () => {
            const notes = [];
            if (typeof lectureRecordings !== "undefined" && Array.isArray(lectureRecordings)) {
                for (const recording of lectureRecordings) {
                    if (recording && typeof recording.summary === "string" && recording.summary.trim()) {
                        notes.push({ title: recording.title || "Lecture notes", text: recording.summary });
                    }
                }
            }
            if (notes.length === 0) {
                setStatus("No saved notes yet. Save notes on the Lectures & Notes page first.");
                return;
            }
            const result = addCardsFromNotes(cards, notes, todayString());
            if (result.added.length === 0) {
                setStatus(
                    "No new cards found. Cards come from lines like \"Term: meaning\" or \"Q: question\" followed by \"A: answer\"."
                );
                return;
            }
            cards = cards.concat(result.added);
            if (saveCards()) {
                setStatus(
                    `Added ${result.added.length} ${result.added.length === 1 ? "card" : "cards"} from your notes` +
                    (result.skipped ? ` (${result.skipped} already existed).` : ".") +
                    (result.full ? " The card limit was reached." : "")
                );
            }
            renderAll();
        });

        el("exportCards").addEventListener("click", () => {
            if (cards.length === 0) {
                setStatus("There are no cards to export yet.");
                return;
            }
            downloadFile(
                `studymate-flashcards-${todayString()}.csv`,
                `\uFEFF${flashcardsToCsv(cards)}`,
                "text/csv;charset=utf-8"
            );
            setStatus("Cards exported as a CSV file.");
        });

        el("flashcardList").addEventListener("click", event => {
            if (!(event.target instanceof Element)) return;
            const button = event.target.closest("[data-card-delete]");
            if (!button) return;
            const before = cards;
            cards = cards.filter(card => card.id !== button.dataset.cardDelete);
            if (session) {
                const deletedId = button.dataset.cardDelete;
                const removedBefore = session.queue
                    .slice(0, session.position)
                    .filter(id => id === deletedId).length;
                session.queue = session.queue.filter(id => id !== deletedId);
                session.position = Math.max(0, session.position - removedBefore);
                revealed = false;
            }
            if (!saveCards()) cards = before;
            else setStatus("Card deleted.");
            renderAll();
        });

        renderAll();
    })();
}
