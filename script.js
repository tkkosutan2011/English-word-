// 1. パスコードロック制御（0905）を最初に確実に動かす
const PASSCODE = "0905";
const lockScreen = document.getElementById("lock-screen");
const mainApp = document.getElementById("main-app");
const passcodeInput = document.getElementById("passcode-input");
const unlockBtn = document.getElementById("unlock-btn");
const lockError = document.getElementById("lock-error");

let db, wordsCol, statsDocRef;
let firestoreFuncs = {};

function unlockSuccess() {
  localStorage.setItem("vocab_unlocked", "true");
  lockScreen.classList.add("hidden");
  mainApp.classList.remove("hidden");
  startFirebase();
}

unlockBtn.addEventListener("click", () => {
  if (passcodeInput.value.trim() === PASSCODE) {
    unlockSuccess();
  } else {
    lockError.classList.remove("hidden");
    passcodeInput.value = "";
  }
});

passcodeInput.addEventListener("keyup", (e) => {
  if (e.key === "Enter") unlockBtn.click();
});

if (localStorage.getItem("vocab_unlocked") === "true") {
  unlockSuccess();
}

// 2. Firebase接続（ドメインを分割して記述）
async function startFirebase() {
  const syncStatus = document.getElementById("sync-status");
  try {
    const host = "www." + "gstatic" + ".com";
    const base = "https://" + host + "/firebasejs/11.0.1/";
    const appMod = await import(base + "firebase-app.js");
    const fsMod = await import(base + "firebase-firestore.js");

    firestoreFuncs = fsMod;

    const firebaseConfig = {
      apiKey: "AIzaSyB0TxlRRRHwvc1rRv_0sHe5P9eaDBgIUpI",
      authDomain: "english-word-app-a0d1e." + "firebaseapp" + ".com",
      projectId: "english-word-app-a0d1e",
      storageBucket: "english-word-app-a0d1e." + "firebasestorage" + ".app",
      messagingSenderId: "331188321805",
      appId: "1:331188321805:web:d1115c1039147af911df44"
    };

    const app = appMod.initializeApp(firebaseConfig);
    db = fsMod.getFirestore(app);
    wordsCol = fsMod.collection(db, "words");
    statsDocRef = fsMod.doc(db, "meta", "stats");

    fsMod.onSnapshot(wordsCol, (snapshot) => {
      allWords = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      allWords.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      const activeWords = allWords.filter(w => w.active !== false);
      document.getElementById("total-word-count").textContent = allWords.length;
      document.getElementById("active-word-count").textContent = activeWords.length;
      syncStatus.textContent = "✅ Googleデータベースと同期済み";

      if (document.getElementById("screen-list").classList.contains("active")) {
        renderWordList();
      }
    }, (err) => {
      syncStatus.textContent = "⚠️ 接続エラー（Firebaseのルールを確認してください）";
      console.error(err);
    });
  } catch (e) {
    syncStatus.textContent = "⚠️ データベース読み込み失敗: " + e.message;
    console.error(e);
  }
}

let allWords = [];
let quizQuestions = [];
let currentIndex = 0;
let score = 0;
let sessionResults = [];
let waitingForNext = false;

const screens = {
  home: document.getElementById("screen-home"),
  quiz: document.getElementById("screen-quiz"),
  result: document.getElementById("screen-result"),
  add: document.getElementById("screen-add"),
  list: document.getElementById("screen-list"),
  data: document.getElementById("screen-data")
};

const navBtns = {
  home: document.getElementById("nav-home"),
  add: document.getElementById("nav-add"),
  list: document.getElementById("nav-list"),
  data: document.getElementById("nav-data")
};

function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove("active"));
  screens[name].classList.add("active");

  Object.entries(navBtns).forEach(([key, btn]) => {
    btn.classList.toggle("active", key === name);
  });

  if (name !== "quiz") {
    document.getElementById("next-overlay").classList.add("hidden");
    waitingForNext = false;
  }
  if (name === "list") renderWordList();
  if (name === "data") renderDataScreen();
}

navBtns.home.addEventListener("click", () => showScreen("home"));
navBtns.add.addEventListener("click", () => showScreen("add"));
navBtns.list.addEventListener("click", () => showScreen("list"));
navBtns.data.addEventListener("click", () => showScreen("data"));

document.getElementById("auto-translate-btn").addEventListener("click", async () => {
  const wordText = document.getElementById("input-word").value.trim();
  const meaningInput = document.getElementById("input-meaning");
  const btn = document.getElementById("auto-translate-btn");

  if (!wordText) {
    alert("先に英単語や熟語を入力してください。");
    return;
  }

  btn.textContent = "取得中...";
  btn.disabled = true;

  try {
    const apiHost = "api.mymemory." + "translated" + ".net";
    const url = "https://" + apiHost + "/get?q=" + encodeURIComponent(wordText) + "&langpair=en|ja";
    const res = await fetch(url);
    const data = await res.json();
    if (data && data.responseData && data.responseData.translatedText) {
      meaningInput.value = data.responseData.translatedText;
    } else {
      alert("自動取得できませんでした。手入力してください。");
    }
  } catch (e) {
    alert("通信エラーが発生しました。手入力してください。");
  } finally {
    btn.textContent = "✨ 和訳を自動取得";
    btn.disabled = false;
  }
});

document.getElementById("save-word-btn").addEventListener("click", async () => {
  const wordVal = document.getElementById("input-word").value.trim();
  const posVal = document.getElementById("input-pos").value;
  const meaningVal = document.getElementById("input-meaning").value.trim();
  const memoVal = document.getElementById("input-memo").value.trim();
  const msgEl = document.getElementById("add-message");

  if (!wordVal || !meaningVal) {
    msgEl.style.color = "#dc2626";
    msgEl.textContent = "⚠️ 英単語と和訳の両方を入力してください。";
    return;
  }

  const isDuplicate = allWords.some(
    w => w.word.toLowerCase() === wordVal.toLowerCase()
  );
  if (isDuplicate) {
    msgEl.style.color = "#dc2626";
    msgEl.textContent = `⚠️ 「${wordVal}」はすでに登録されています！`;
    return;
  }

  const saveBtn = document.getElementById("save-word-btn");
  saveBtn.disabled = true;
  msgEl.style.color = "#0284c7";
  msgEl.textContent = "保存中...";

  try {
    await firestoreFuncs.addDoc(wordsCol, {
      word: wordVal,
      pos: posVal,
      meaning: meaningVal,
      memo: memoVal,
      active: true,
      createdAt: Date.now()
    });

    document.getElementById("input-word").value = "";
    document.getElementById("input-meaning").value = "";
    document.getElementById("input-memo").value = "";
    msgEl.style.color = "#15803d";
    msgEl.textContent = `✅ 「${wordVal}」を登録しました！`;
  } catch (e) {
    msgEl.style.color = "#dc2626";
    msgEl.textContent = "❌ 保存に失敗しました。通信環境を確認してください。";
  } finally {
    saveBtn.disabled = false;
  }
});
const searchInput = document.getElementById("search-word-input");
searchInput.addEventListener("input", renderWordList);

function renderWordList() {
  const ul = document.getElementById("word-list-ul");
  const keyword = searchInput.value.trim().toLowerCase();
  ul.innerHTML = "";

  const filtered = allWords.filter(w =>
    w.word.toLowerCase().includes(keyword) ||
    w.meaning.toLowerCase().includes(keyword) ||
    (w.memo && w.memo.toLowerCase().includes(keyword))
  );

  document.getElementById("list-count-badge").textContent = `${filtered.length}語`;

  if (filtered.length === 0) {
    ul.innerHTML = `<li class="word-list-item"><span>該当する単語がありません。</span></li>`;
    return;
  }

  filtered.forEach(item => {
    const isActive = item.active !== false;
    const li = document.createElement("li");
    li.className = `word-list-item ${isActive ? "" : "inactive"}`;

    li.innerHTML = `
      <div class="word-item-main">
        <div class="word-item-title">
          <span class="pos-badge small">${item.pos || "名"}</span>
          <span>${item.word}</span>
        </div>
        <div class="word-item-meaning">${item.meaning}</div>
        ${item.memo ? `<div class="word-item-memo">📝 ${item.memo}</div>` : ""}
      </div>
      <div class="word-item-actions">
        <button class="toggle-btn ${isActive ? "on" : "off"}">${isActive ? "出題中" : "休止中"}</button>
        <button class="danger-btn">削除</button>
      </div>
    `;

    li.querySelector(".toggle-btn").addEventListener("click", async () => {
      await firestoreFuncs.updateDoc(firestoreFuncs.doc(db, "words", item.id), {
        active: !isActive
      });
    });

    li.querySelector(".danger-btn").addEventListener("click", async () => {
      if (confirm(`「${item.word}」を完全に削除しますか？`)) {
        await firestoreFuncs.deleteDoc(firestoreFuncs.doc(db, "words", item.id));
      }
    });

    ul.appendChild(li);
  });
}

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function startQuiz() {
  const activeWords = allWords.filter(w => w.active !== false);

  if (activeWords.length < 2) {
    alert("テストを始めるには、出題対象の単語を最低2語以上登録してください（「追加」タブから登録できます）。");
    return;
  }

  const shuffled = shuffle(activeWords);
  quizQuestions = shuffled.slice(0, 20);
  currentIndex = 0;
  score = 0;
  sessionResults = [];
  waitingForNext = false;

  showScreen("quiz");
  renderQuestion();
}

document.getElementById("start-btn").addEventListener("click", startQuiz);
document.getElementById("retry-btn").addEventListener("click", startQuiz);
document.getElementById("to-data-btn").addEventListener("click", () => showScreen("data"));

const feedbackBox = document.getElementById("feedback-box");
const feedbackText = document.getElementById("feedback-text");
const feedbackAnswer = document.getElementById("feedback-answer");
const feedbackMemo = document.getElementById("feedback-memo");
const choiceBtns = document.querySelectorAll(".choice-btn");
const nextOverlay = document.getElementById("next-overlay");

function renderQuestion() {
  waitingForNext = false;
  nextOverlay.classList.add("hidden");
  feedbackBox.classList.add("hidden");
  feedbackBox.classList.remove("correct", "wrong");
  feedbackMemo.classList.add("hidden");

  const currentItem = quizQuestions[currentIndex];
  const totalQ = quizQuestions.length;

  document.getElementById("question-progress").textContent = `第 ${currentIndex + 1} / ${totalQ} 問`;
  document.getElementById("current-score").textContent = `正解数: ${score}`;
  document.getElementById("question-pos").textContent = currentItem.pos || "名";

  const wordEl = document.getElementById("question-word");
  wordEl.textContent = currentItem.word;
  wordEl.classList.toggle("long-text", currentItem.word.length >= 18);

  const wrongPool = allWords.filter(item => item.word !== currentItem.word && item.meaning !== currentItem.meaning);
  const uniqueMeanings = [...new Set(wrongPool.map(item => item.meaning))];
  const wrongChoices = shuffle(uniqueMeanings).slice(0, 4);
  const allChoices = shuffle([currentItem.meaning, ...wrongChoices]);

  choiceBtns.forEach((btn, idx) => {
    if (idx < allChoices.length) {
      btn.textContent = allChoices[idx];
      btn.disabled = false;
      btn.className = "choice-btn";
      btn.classList.remove("hidden");
    } else {
      btn.classList.add("hidden");
    }
  });
}
choiceBtns.forEach(btn => {
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (waitingForNext) return;

    const selectedBtn = e.currentTarget;
    const selectedMeaning = selectedBtn.textContent;
    const currentItem = quizQuestions[currentIndex];
    const isCorrect = selectedMeaning === currentItem.meaning;

    choiceBtns.forEach(b => {
      b.disabled = true;
      if (!b.classList.contains("hidden") && b.textContent === currentItem.meaning) {
        b.classList.add(isCorrect ? "selected-correct" : "show-correct");
      }
    });

    if (isCorrect) {
      score++;
      feedbackText.textContent = "⭕ 正解！";
      feedbackAnswer.textContent = "";
      feedbackBox.classList.add("correct");
    } else {
      selectedBtn.classList.add("selected-wrong");
      feedbackText.textContent = "❌ 間違い";
      feedbackAnswer.textContent = `正解: ${currentItem.meaning}`;
      feedbackBox.classList.add("wrong");
    }

    if (currentItem.memo) {
      feedbackMemo.textContent = `📝 メモ: ${currentItem.memo}`;
      feedbackMemo.classList.remove("hidden");
    }

    feedbackBox.classList.remove("hidden");
    document.getElementById("current-score").textContent = `正解数: ${score}`;

    sessionResults.push({
      word: currentItem.word,
      pos: currentItem.pos || "名",
      meaning: currentItem.meaning,
      isCorrect: isCorrect
    });

    setTimeout(() => {
      waitingForNext = true;
      nextOverlay.classList.remove("hidden");
    }, 150);
  });
});

nextOverlay.addEventListener("click", () => {
  if (!waitingForNext) return;
  currentIndex++;
  if (currentIndex < quizQuestions.length) {
    renderQuestion();
  } else {
    finishQuiz();
  }
});

async function finishQuiz() {
  waitingForNext = false;
  nextOverlay.classList.add("hidden");

  document.getElementById("final-score-num").textContent = score;
  document.getElementById("final-total-num").textContent = quizQuestions.length;

  const resultList = document.getElementById("result-list");
  resultList.innerHTML = "";
  sessionResults.forEach((res, idx) => {
    const li = document.createElement("li");
    li.className = "result-item";
    li.innerHTML = `
      <span class="badge ${res.isCorrect ? "ok" : "ng"}">${res.isCorrect ? "正解" : "間違い"}</span>
      <div class="word-info">
        <strong>${idx + 1}. <span class="pos-badge small">${res.pos}</span>${res.word}</strong>
        <div style="font-size:0.9rem;color:#64748b;">${res.meaning}</div>
      </div>
    `;
    resultList.appendChild(li);
  });

  showScreen("result");
  await saveStatsToCloud();
}

async function saveStatsToCloud() {
  try {
    const snap = await firestoreFuncs.getDoc(statsDocRef);
    const data = snap.exists() ? snap.data() : { sessions: [], mistakes: {} };

    const now = new Date();
    const dateStr = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    data.sessions.unshift({
      date: dateStr,
      score: score,
      total: quizQuestions.length
    });
    if (data.sessions.length > 50) data.sessions = data.sessions.slice(0, 50);

    sessionResults.forEach(res => {
      if (!res.isCorrect) {
        if (!data.mistakes[res.word]) {
          data.mistakes[res.word] = { meaning: res.meaning, pos: res.pos, count: 0 };
        }
        data.mistakes[res.word].count += 1;
      }
    });

    await firestoreFuncs.setDoc(statsDocRef, data);
  } catch (e) {
    console.error("成績保存エラー:", e);
  }
}

async function renderDataScreen() {
  const snap = await firestoreFuncs.getDoc(statsDocRef);
  const data = snap.exists() ? snap.data() : { sessions: [], mistakes: {} };

  const totalSessions = data.sessions.length;
  const totalQuestions = data.sessions.reduce((sum, s) => sum + s.total, 0);
  const totalCorrect = data.sessions.reduce((sum, s) => sum + s.score, 0);
  const accuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  document.getElementById("stat-sessions").textContent = `${totalSessions}回`;
  document.getElementById("stat-total-q").textContent = `${totalQuestions}問`;
  document.getElementById("stat-accuracy").textContent = `${accuracy}%`;

  const mistakeList = document.getElementById("mistake-list");
  mistakeList.innerHTML = "";
  const entries = Object.entries(data.mistakes || {}).sort((a, b) => b[1].count - a[1].count);

  if (entries.length === 0) {
    mistakeList.innerHTML = `<li class="mistake-item"><span>まだ間違えた単語はありません。</span></li>`;
  } else {
    entries.forEach(([word, info]) => {
      const li = document.createElement("li");
      li.className = "mistake-item";
      li.innerHTML = `
        <div class="word-info" style="margin-left:0;">
          <strong><span class="pos-badge small">${info.pos || "名"}</span>${word}</strong>
          <div style="font-size:0.85rem;color:#64748b;">${info.meaning}</div>
        </div>
        <span class="mistake-count">${info.count}回ミス</span>
      `;
      mistakeList.appendChild(li);
    });
  }

  const historyList = document.getElementById("history-list");
  historyList.innerHTML = "";
  if (data.sessions.length === 0) {
    historyList.innerHTML = `<li class="history-item"><span>まだテスト履歴がありません。</span></li>`;
  } else {
    data.sessions.forEach(s => {
      const li = document.createElement("li");
      li.className = "history-item";
      li.innerHTML = `<span>${s.date}</span> <strong>${s.score} / ${s.total} 問正解</strong>`;
      historyList.appendChild(li);
    });
  }
}

document.getElementById("reset-data-btn").addEventListener("click", async () => {
  if (confirm("クラウド上の成績履歴とミス回数をすべてリセットしますか？（登録した単語は消えません）")) {
    await firestoreFuncs.setDoc(statsDocRef, { sessions: [], mistakes: {} });
    renderDataScreen();
  }
});
