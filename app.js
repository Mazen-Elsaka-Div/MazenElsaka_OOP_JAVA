/**
 * JavaExam Pro — Application Logic
 * Reads exam_questions.json and renders an interactive quiz UI
 */

// ─── STATE ────────────────────────────────────────────────────
let examData      = null;   // Full parsed JSON
let finalExamData = null;   // Final exam 2026 (separate from lectures)
let currentLecture = null;  // Currently active lecture object
let questions     = [];     // Flat array of questions for current lecture
let currentIndex  = 0;      // Current question index (0-based)
let answers       = [];     // Array of { answered: bool, correct: bool, skipped: bool, flagged: bool }
let score         = 0;

// Feature State variables
let flashcardWrong   = [];   // Wrong question objects for review
let flashcardIndex   = 0;    // Current flashcard
let flashcardFlipped = false;
let pendingResumeLecture = null; // Store lecture while user is deciding to resume

// ─── INIT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  try {
    const [mainRes, advRes, lec6Res, lec7Res, lec8Res, lec9Res, finalRes] = await Promise.all([
      fetch('exam_questions_bundle/course_questions.json'),
      fetch('exam_questions_bundle/advanced_exam_questions.json'),
      fetch('exam_questions_bundle/lecture6_questions.json'),
      fetch('exam_questions_bundle/lecture7_questions (1).json'),
      fetch('exam_questions_bundle/lecture8_exam_questions.json'),
      fetch('exam_questions_bundle/lecture9_exam_questions.json'),
      fetch('exam_questions_bundle/final_exam_2026.json')
    ]);
    if (!mainRes.ok) throw new Error('Could not load course_questions.json');
    if (!advRes.ok)  throw new Error('Could not load advanced_exam_questions.json');
    if (!lec6Res.ok) throw new Error('Could not load lecture6_questions.json');
    if (!lec7Res.ok) throw new Error('Could not load lecture7_questions (1).json');
    if (!lec8Res.ok) throw new Error('Could not load lecture8_exam_questions.json');
    if (!lec9Res.ok) throw new Error('Could not load lecture9_exam_questions.json');
    if (!finalRes.ok) throw new Error('Could not load final_exam_2026.json');

    const mainData  = await mainRes.json();
    const advData   = await advRes.json();
    const lec6Data  = await lec6Res.json();
    const lec7Data  = await lec7Res.json();
    const lec8Data  = await lec8Res.json();
    const lec9Data  = await lec9Res.json();
    const finalData = await finalRes.json();

    // Helper to normalize Lecture 6 & 7 question structures
    const normalizeQuestions = (rawQuestions, lecturePrefix) => {
      const optionKeys = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
      return rawQuestions.map(q => {
        let mappedOptions = {};
        let mappedAnswer = 'a';
        let questionText = q.question;

        if (q.type === 'order_code') {
          // Format order_code questions with its pieces
          if (q.pieces && q.pieces.length > 0) {
            questionText += "\n\n" + q.pieces.join("\n");
          }
          
          const correctString = q.answer;
          const parts = correctString.split(',').map(s => s.trim());
          const optionStrings = new Set([correctString]);
          
          const shuffle = (array) => {
            const arr = [...array];
            for (let i = arr.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
          };

          let attempts = 0;
          while (optionStrings.size < 4 && attempts < 100) {
            const shuffled = shuffle(parts).join(', ');
            optionStrings.add(shuffled);
            attempts++;
          }

          const shuffledOptionsList = shuffle(Array.from(optionStrings));
          shuffledOptionsList.forEach((opt, idx) => {
            const key = optionKeys[idx] || String.fromCharCode(97 + idx);
            mappedOptions[key] = opt;
          });

          const ansIdx = shuffledOptionsList.indexOf(correctString);
          mappedAnswer = optionKeys[ansIdx] || String.fromCharCode(97 + ansIdx);
        } else {
          // Standard MCQ
          q.options.forEach((opt, idx) => {
            const key = optionKeys[idx] || String.fromCharCode(97 + idx);
            mappedOptions[key] = opt;
          });

          const ansIdx = q.options.indexOf(q.answer);
          mappedAnswer = ansIdx !== -1 ? (optionKeys[ansIdx] || String.fromCharCode(97 + ansIdx)) : 'a';
        }

        // Map type and difficulty
        let mappedType = 'mcq_concept';
        let mappedDifficulty = q.difficulty || 'easy';

        if (q.type === 'code' || q.type === 'code_output' || q.type === 'order_code') {
          mappedType = 'mcq_output';
          mappedDifficulty = 'hard';
        } else if (q.type === 'spot_the_error') {
          mappedType = 'mcq_error';
          mappedDifficulty = 'hard';
        }

        return {
          id: `${lecturePrefix}_Q_${q.id}`,
          type: mappedType,
          difficulty: mappedDifficulty,
          question: questionText,
          options: mappedOptions,
          answer: mappedAnswer,
          explanation: q.explanation || ''
        };
      });
    };

    const lec6Lecture = {
      id: "lecture_6",
      title: lec6Data.lecture || "Lecture 6 - Multidimensional Arrays & String Methods",
      questions: normalizeQuestions(lec6Data.questions, "L6")
    };

    const lec7Lecture = {
      id: "lecture_7",
      title: lec7Data.lecture || "Lecture 7 - Methods, Objects, and Classes",
      questions: normalizeQuestions(lec7Data.questions, "L7")
    };

    // Normalize Lecture 8
    const lec8Lecture = {
      id: "lecture_8",
      title: lec8Data.lecture.title,
      questions: lec8Data.lecture.questions.map(q => {
        if (q.type === 'code_write' && q.answer && !q.model_answer) {
          q.model_answer = q.answer;
        }
        return q;
      })
    };

    // Normalize Lecture 9
    const lec9Lecture = {
      id: "lecture_9",
      title: lec9Data.lecture.title,
      questions: lec9Data.lecture.questions.map(q => {
        if (q.type === 'code_write' && q.answer && !q.model_answer) {
          q.model_answer = q.answer;
        }
        return q;
      })
    };

    // Mark the advanced lecture as special so we can style it differently
    const advLecture = advData.lectures[0];
    advLecture._isFinalExam = true;

    examData = {
      course: mainData.course,
      lectures: [...mainData.lectures, lec6Lecture, lec7Lecture, lec8Lecture, lec9Lecture, advLecture]
    };

    // ── Final Exam 2026 — stored SEPARATELY, not in lectures array ──
    // Questions already use {a,b,c,d} options object + letter answer; just pass through.
    const normalizedFinalQuestions = finalData.questions.map(q => ({
      id:          `FIN_${q.id}`,
      type:        normalizeFinalType(q.type),
      difficulty:  q.difficulty || 'medium',
      question:    q.question,
      options:     q.options,   // Already {a,b,c,d} format
      answer:      q.answer,    // Already letter key
      explanation: (q.explanation || '').replace(/\[cite:[^\]]*\]/g, '')
    }));

    finalExamData = {
      id:        'final_exam_2026',
      title:     finalData.exam || 'Final Comprehensive Exam Mock 2026',
      course:    finalData.course,
      questions: normalizedFinalQuestions
    };

    renderLanding();
  } catch (e) {
    document.body.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;
                  font-family:Inter,sans-serif;color:#f87171;flex-direction:column;gap:12px;
                  background:#080d1a;text-align:center;padding:20px;">
        <span style="font-size:2.5rem">⚠️</span>
        <strong style="font-size:1.2rem">Failed to load exam questions</strong>
        <p style="color:#94a3b8;font-size:.9rem">
          Make sure the <code style="color:#06b6d4">exam_questions_bundle/</code> folder is next to <code style="color:#06b6d4">index.html</code><br/>
          and you're opening via a local server (not file://).<br/><br/>
          Error: ${e.message}
        </p>
        <p style="color:#64748b;font-size:.8rem">Tip: Run <code style="color:#fbbf24">npx serve .</code> in the project folder</p>
      </div>`;
  }
});

// ─── LANDING RENDER ───────────────────────────────────────────
function renderLanding() {
  // Count total questions across all lectures
  let total = 0;
  examData.lectures.forEach(l => total += l.questions.length);
  const statEl = document.getElementById('stat-total-q');
  if (statEl) statEl.textContent = total;

  // Count real lectures (exclude final exam card, and add +1 for lecture_3_4 being two lectures)
  const realLecCount = examData.lectures.filter(l => !l._isFinalExam).length;
  const statLec = document.getElementById('stat-total-lec');
  if (statLec) statLec.textContent = realLecCount + 1;

  const grid = document.getElementById('lecture-grid');
  grid.innerHTML = '';

  const icons  = ['☕', '🔀', '🔄', '📦', '🔠', '🧩', '🔗'];
  const colors = [
    'linear-gradient(135deg,rgba(59,130,246,0.2),rgba(6,182,212,0.1))',
    'linear-gradient(135deg,rgba(139,92,246,0.2),rgba(59,130,246,0.1))',
    'linear-gradient(135deg,rgba(16,185,129,0.2),rgba(6,182,212,0.1))',
    'linear-gradient(135deg,rgba(245,158,11,0.2),rgba(239,68,68,0.1))',
    'linear-gradient(135deg,rgba(6,182,212,0.2),rgba(139,92,246,0.1))',
    'linear-gradient(135deg,rgba(236,72,153,0.2),rgba(239,68,68,0.1))',
    'linear-gradient(135deg,rgba(16,185,129,0.25),rgba(6,182,212,0.15))'
  ];

  examData.lectures.forEach((lecture, idx) => {
    const isFinal    = !!lecture._isFinalExam;
    const isMega     = lecture.id === 'lecture_8';
    const typeCounts = countTypes(lecture.questions);
    const card       = document.createElement('div');

    // Select correct styling class
    if (isFinal) {
      card.className = 'lecture-card lecture-card--final';
    } else if (isMega) {
      card.className = 'lecture-card lecture-card--mega';
    } else {
      card.className = 'lecture-card';
    }
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.setAttribute('id', `lecture-card-${lecture.id}`);

    // Determine the label shown on the card
    let lectureLabel;
    if (isFinal) {
      lectureLabel = '🎯 Final Exam';
    } else if (isMega) {
      lectureLabel = '💎 Mega Lecture 8';
    } else {
      lectureLabel = `Lecture ${lecture.id.replace('lecture_', '').replace('_', ' & ')}`;
    }

    let iconHtml;
    if (isFinal) {
      iconHtml = `<div class="lecture-icon lecture-icon--final">🏆</div>`;
    } else if (isMega) {
      iconHtml = `<div class="lecture-icon lecture-icon--mega">💎</div>`;
    } else {
      iconHtml = `<div class="lecture-icon" style="background:${colors[idx % colors.length]}">${icons[idx % colors.length]}</div>`;
    }

    let btnHtml;
    if (isFinal) {
      btnHtml = `<button class="btn-start btn-start--final" id="btn-start-${lecture.id}">
                   <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                   Simulate Exam
                 </button>`;
    } else if (isMega) {
      btnHtml = `<button class="btn-start btn-start--mega" id="btn-start-${lecture.id}">
                   <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                   Master OOP
                 </button>`;
    } else {
      btnHtml = `<button class="btn-start" id="btn-start-${lecture.id}">
                   <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                   Start Exam
                 </button>`;
    }

    const prog = loadProgress(lecture.id);
    const hasProgress = prog && prog.pct > 0;
    const progressPct = hasProgress ? prog.pct : 0;
    
    // Add resume badge inside header
    const resumeBadgeHtml = hasProgress ? `<span class="lecture-card-badge">Resume</span>` : '';
    
    // Progress bar html
    const progressHtml = `
      <div class="lecture-progress">
        <div class="lecture-progress-fill" style="width: ${progressPct}%"></div>
      </div>
    `;

    card.innerHTML = `
      ${resumeBadgeHtml}
      <div class="lecture-card-header">
        ${iconHtml}
        <div>
          <div class="lecture-id ${isFinal ? 'lecture-id--final' : (isMega ? 'lecture-id--mega' : '')}">${lectureLabel}</div>
        </div>
      </div>
      <div class="lecture-title">${escHtml(lecture.title)}</div>
      <div class="lecture-q-count">${lecture.questions.length} questions</div>
      <div class="lecture-type-chips">
        ${typeCounts.concept ? `<span class="type-chip chip-concept">Concept ×${typeCounts.concept}</span>` : ''}
        ${typeCounts.output  ? `<span class="type-chip chip-output">Output ×${typeCounts.output}</span>`   : ''}
        ${typeCounts.error   ? `<span class="type-chip chip-error">Error ×${typeCounts.error}</span>`      : ''}
        ${typeCounts.code    ? `<span class="type-chip chip-code">Code Write ×${typeCounts.code}</span>`   : ''}
      </div>
      ${btnHtml}
      ${progressHtml}
    `;
    card.addEventListener('click', () => startLecture(lecture));
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') startLecture(lecture); });
    grid.appendChild(card);
  });

  // Render Final Exam 2026 as a completely separate hero block
  renderFinalExamSection();
}

function countTypes(questions) {
  const counts = { concept: 0, output: 0, error: 0, code: 0 };
  questions.forEach(q => {
    if (q.type === 'mcq_concept') counts.concept++;
    else if (q.type === 'mcq_output') counts.output++;
    else if (q.type === 'mcq_error') counts.error++;
    else if (q.type === 'code_write') counts.code++;
  });
  return counts;
}

// Maps raw final exam question types to internal type strings
function normalizeFinalType(rawType) {
  switch (rawType) {
    case 'mcq_output':      return 'mcq_output';
    case 'mcq_error':       return 'mcq_error';
    case 'code_completion': return 'mcq_output';
    case 'code_ordering':   return 'mcq_output';
    default:                return 'mcq_concept';
  }
}

// ─── FINAL EXAM 2026 SECTION RENDER ───────────────────────────
function renderFinalExamSection() {
  const container = document.getElementById('final-exam-section');
  if (!container || !finalExamData) return;

  const q     = finalExamData.questions.length;
  const types = countTypes(finalExamData.questions);

  // Difficulty counts
  let easy = 0, med = 0, hard = 0;
  finalExamData.questions.forEach(qt => {
    if (qt.difficulty === 'easy')   easy++;
    else if (qt.difficulty === 'hard') hard++;
    else med++;
  });

  const topics = [
    { label: '☕ Java Basics',      cls: 'pill-blue'   },
    { label: '🔄 Control Flow',     cls: 'pill-cyan'   },
    { label: '📦 Arrays & Strings', cls: 'pill-green'  },
    { label: '🧩 OOP Pillars',      cls: 'pill-purple' },
    { label: '🏗️ Classes & Objects', cls: 'pill-orange' },
    { label: '🔗 Inheritance',       cls: 'pill-red'    },
    { label: '🔀 Polymorphism',      cls: 'pill-pink'   },
    { label: '🛡️ Encapsulation',     cls: 'pill-blue'   },
    { label: '🔮 Abstraction',       cls: 'pill-purple' },
    { label: '🗂️ Modifiers',         cls: 'pill-cyan'   },
    { label: '📐 UML',              cls: 'pill-green'  },
    { label: '🔧 Methods',          cls: 'pill-orange' },
  ];

  const topicPills = topics.map(t =>
    `<span class="final-topic-pill ${t.cls}">${t.label}</span>`
  ).join('');

  const distinctTypeCount = [types.concept, types.output, types.error, types.code].filter(n => n > 0).length;

  container.innerHTML = `
    <div class="final-exam-hero-border-wrap">
      <div class="final-exam-hero">
        <div class="final-exam-content">
          <!-- Aurora orbs -->
          <div class="final-orb final-orb-1"></div>
          <div class="final-orb final-orb-2"></div>
          <div class="final-orb final-orb-3"></div>
          <!-- Scanlines -->
          <div class="final-scanlines"></div>

          <!-- Trophy decoration -->
          <div class="final-deco">
            <div class="final-deco-ring">
              <span class="final-deco-emoji">🏆</span>
            </div>
          </div>

          <div class="final-inner">
            <div class="final-tag">
              <span class="final-tag-pulse"></span>
              Final Comprehensive Exam · 2026
            </div>

            <div class="final-title">
              <span class="final-title-grad">Prove Your Mastery.</span><br/>
              <span style="color:#f1f5f9;">The Ultimate Java OOP Challenge</span>
            </div>

            <p class="final-subtitle">
              All lectures. All OOP pillars. One definitive exam.<br/>
              ${q} carefully crafted questions spanning the entire Object-Oriented Programming in Java course — from core basics to advanced design patterns.
            </p>

            <div class="final-stats">
              <div class="final-stat-chip">
                <span class="final-stat-icon">📋</span>
                <div>
                  <div class="final-stat-num">${q}</div>
                  <div class="final-stat-label">Questions</div>
                </div>
              </div>
              <div class="final-stat-chip">
                <span class="final-stat-icon">🟢</span>
                <div>
                  <div class="final-stat-num">${easy}</div>
                  <div class="final-stat-label">Easy</div>
                </div>
              </div>
              <div class="final-stat-chip">
                <span class="final-stat-icon">🟡</span>
                <div>
                  <div class="final-stat-num">${med}</div>
                  <div class="final-stat-label">Medium</div>
                </div>
              </div>
              <div class="final-stat-chip">
                <span class="final-stat-icon">🔴</span>
                <div>
                  <div class="final-stat-num">${hard}</div>
                  <div class="final-stat-label">Hard</div>
                </div>
              </div>
              <div class="final-stat-chip">
                <span class="final-stat-icon">📊</span>
                <div>
                  <div class="final-stat-num">${distinctTypeCount}</div>
                  <div class="final-stat-label">Question Types</div>
                </div>
              </div>
            </div>

            <div class="final-topics">
              ${topicPills}
            </div>

            <div class="btn-final-wrap">
              <div class="btn-final-ring"></div>
              <button
                class="btn-final-exam"
                id="btn-start-final-exam"
                onclick="startLecture(finalExamData)"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                Begin Final Exam 2026
              </button>
            </div>

            <div class="final-difficulty-row">
              <span class="final-diff-label">Difficulty:</span>
              <span class="diff-pill diff-pill-easy">🟢 Easy: ${easy}</span>
              <span class="diff-pill diff-pill-medium">🟡 Medium: ${med}</span>
              <span class="diff-pill diff-pill-hard">🔴 Hard: ${hard}</span>
            </div>

            <div class="final-creator">
              <span class="creator-badge">✨ Created by Mazen Elsakka</span>
              <span>· Object Oriented Programming in Java · 2026</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ─── START LECTURE ─────────────────────────────────────────────
function startLecture(lecture) {
  const prog = loadProgress(lecture.id);
  if (prog && prog.answers && prog.answers.some(a => a.answered)) {
    // Show resume modal
    pendingResumeLecture = lecture;
    document.getElementById('resume-pct-value').textContent = `${prog.pct}%`;
    document.getElementById('resume-modal').style.display = 'flex';
    return;
  }
  
  // Start fresh
  startLectureExecution(lecture, null);
}

function handleResumeDecision(shouldResume) {
  document.getElementById('resume-modal').style.display = 'none';
  if (!pendingResumeLecture) return;
  
  if (shouldResume) {
    const prog = loadProgress(pendingResumeLecture.id);
    startLectureExecution(pendingResumeLecture, prog);
  } else {
    // Clear saved progress and start fresh
    clearProgress(pendingResumeLecture.id);
    startLectureExecution(pendingResumeLecture, null);
  }
  pendingResumeLecture = null;
}

function startLectureExecution(lecture, savedProgress) {
  currentLecture = lecture;
  questions      = lecture.questions;
  
  if (savedProgress) {
    score   = savedProgress.score;
    answers = questions.map((q, idx) => {
      const saved = savedProgress.answers.find(a => a.qId === q.id);
      return saved ? {
        answered: saved.answered,
        correct: saved.correct,
        skipped: !!saved.skipped,
        userAnswer: saved.userAnswer,
        flagged: !!saved.flagged
      } : { answered: false, correct: false, skipped: false, userAnswer: null, flagged: false };
    });
    
    // Find the first unanswered question to jump to
    const nextUnansweredIdx = answers.findIndex(a => !a.answered);
    currentIndex = nextUnansweredIdx !== -1 ? nextUnansweredIdx : 0;
  } else {
    currentIndex   = 0;
    score          = 0;
    answers        = questions.map(() => ({ answered: false, correct: false, skipped: false, userAnswer: null, flagged: false }));
  }

  showPage('page-quiz');
  document.getElementById('quiz-lecture-label').textContent = lecture.title;

  buildQuestionNav();
  renderQuestion(currentIndex);
}

function buildQuestionNav() {
  const nav = document.getElementById('question-nav');
  nav.innerHTML = '';
  questions.forEach((_, i) => {
    const pill = document.createElement('button');
    pill.className = 'q-pill';
    if (answers[i].flagged) pill.classList.add('flagged');
    pill.id = `qpill-${i}`;
    pill.textContent = i + 1;
    pill.setAttribute('aria-label', `Go to question ${i + 1}`);
    pill.onclick = () => jumpToQuestion(i);
    nav.appendChild(pill);
  });
}

// ─── RENDER QUESTION ───────────────────────────────────────────
function renderQuestion(index) {
  currentIndex = index;
  const q = questions[index];
  const ans = answers[index];

  // Animate card
  const card = document.getElementById('quiz-card');
  card.style.animation = 'none';
  card.offsetHeight; // reflow
  card.style.animation = '';

  // Progress
  const pct = Math.round(((index + 1) / questions.length) * 100);
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('progress-text').textContent = `Question ${index + 1} of ${questions.length}`;
  document.getElementById('progress-pct').textContent  = pct + '%';
  document.getElementById('nav-q-counter').textContent = `${index + 1} / ${questions.length}`;

  // Score
  const answered = answers.filter(a => a.answered).length;
  document.getElementById('score-display').textContent = `${score} / ${answered}`;

  // Question header meta
  document.getElementById('q-number').textContent = `Q${index + 1}`;

  const typeBadge = document.getElementById('q-type-badge');
  const typeInfo  = getTypeInfo(q.type);
  typeBadge.textContent  = typeInfo.label;
  typeBadge.className    = `q-type-badge ${typeInfo.cls}`;

  const diffEl = document.getElementById('q-difficulty');
  diffEl.textContent = capitalize(q.difficulty || 'easy');
  diffEl.className   = `q-difficulty ${q.difficulty === 'hard' ? 'diff-hard' : 'diff-easy'}`;

  // Update flag button active state
  const flagBtn = document.getElementById('btn-flag');
  if (flagBtn) {
    flagBtn.className = ans.flagged ? 'btn-flag flagged' : 'btn-flag';
  }

  // Question text — detect code blocks in question text
  const { mainText, codeText } = parseQuestionText(q.question);
  document.getElementById('q-text').textContent = mainText;

  const codeBlock = document.getElementById('q-code-block');
  const codePre   = document.getElementById('q-code-pre');
  if (codeText) {
    codeBlock.style.display = 'block';
    codePre.textContent = codeText;
  } else {
    codeBlock.style.display = 'none';
  }

  // Reset panels
  document.getElementById('feedback-panel').style.display = 'none';
  document.getElementById('options-grid').innerHTML = '';
  document.getElementById('options-grid').style.display = 'flex';
  document.getElementById('code-answer-area').style.display = 'none';

  // Render by type
  if (q.type === 'code_write') {
    renderCodeWriteQuestion(q, ans);
  } else {
    renderMCQQuestion(q, ans);
  }

  // Nav pill states
  document.querySelectorAll('.q-pill').forEach((p, i) => {
    p.className = 'q-pill';
    if (answers[i].flagged) p.classList.add('flagged');
    if (i === index) p.classList.add('active');
    else if (answers[i].correct)   p.classList.add('correct');
    else if (answers[i].answered && !answers[i].correct) p.classList.add('wrong');
    else if (answers[i].skipped)   p.classList.add('skipped');
  });

  // Prev/Next buttons
  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  btnPrev.disabled = index === 0;
  const isLast = index === questions.length - 1;
  btnNext.textContent = isLast ? 'Finish' : 'Next';
  btnNext.className   = isLast ? 'btn-nav btn-next finish' : 'btn-nav btn-next';
  btnNext.innerHTML   = isLast
    ? `Finish <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`
    : `Next <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>`;
}

// ─── MCQ ──────────────────────────────────────────────────────
function renderMCQQuestion(q, ans) {
  const grid = document.getElementById('options-grid');
  const already = ans.answered;

  Object.entries(q.options).forEach(([key, val]) => {
    const btn = document.createElement('button');
    btn.className = 'option-btn';
    btn.id = `option-${q.id}-${key}`;
    btn.disabled = already;

    let stateCls = '';
    let icon     = '';
    if (already) {
      if (key === q.answer) { stateCls = 'correct'; icon = '✓'; }
      else if (key === ans.userAnswer && key !== q.answer) { stateCls = 'wrong'; icon = '✗'; }
    }

    btn.classList.add(...(stateCls ? [stateCls] : []));
    btn.innerHTML = `
      <span class="option-letter">${key}</span>
      <span class="option-text">${escHtml(val)}</span>
      <span class="option-icon">${icon}</span>
    `;
    if (!already) btn.onclick = () => selectMCQAnswer(q, key);
    grid.appendChild(btn);
  });

  if (already) {
    showFeedback(ans.correct ? 'correct' : 'wrong', q, null);
  }
}

function selectMCQAnswer(q, selectedKey) {
  const ans     = answers[currentIndex];
  ans.answered  = true;
  ans.userAnswer = selectedKey;
  ans.correct   = selectedKey === q.answer;
  if (ans.correct) score++;

  // Update score display
  const answered = answers.filter(a => a.answered).length;
  document.getElementById('score-display').textContent = `${score} / ${answered}`;

  // Apply visual states to all options
  document.querySelectorAll('.option-btn').forEach(btn => {
    btn.disabled = true;
  });

  Object.keys(q.options).forEach(key => {
    const btn = document.getElementById(`option-${q.id}-${key}`);
    if (!btn) return;
    const iconEl = btn.querySelector('.option-icon');
    if (key === q.answer) {
      btn.classList.add('correct');
      if (iconEl) iconEl.textContent = '✓';
    } else if (key === selectedKey && key !== q.answer) {
      btn.classList.add('wrong');
      if (iconEl) iconEl.textContent = '✗';
    }
  });

  // Update nav pill
  const pill = document.getElementById(`qpill-${currentIndex}`);
  if (pill) {
    pill.classList.remove('active');
    pill.classList.add(ans.correct ? 'correct' : 'wrong');
  }

  showFeedback(ans.correct ? 'correct' : 'wrong', q, null);
  saveProgress();

  // Auto-advance after 1.8s if correct, else wait for user
  if (ans.correct) {
    setTimeout(() => {
      if (currentIndex < questions.length - 1) nextQuestion();
    }, 1800);
  }
}

// ─── CODE WRITE ───────────────────────────────────────────────
function renderCodeWriteQuestion(q, ans) {
  document.getElementById('options-grid').style.display = 'none';
  const codeArea = document.getElementById('code-answer-area');
  codeArea.style.display = 'block';

  const textarea  = document.getElementById('code-textarea');
  const submitBtn = document.getElementById('btn-submit-code');
  const clearBtn  = document.getElementById('btn-clear-code');

  if (ans.answered) {
    textarea.value    = ans.userAnswer || '';
    textarea.disabled = true;
    submitBtn.disabled = true;
    showFeedback('submitted', q, null);
  } else {
    textarea.value    = '';
    textarea.disabled = false;
    submitBtn.disabled = false;
  }

  clearBtn.onclick  = () => { textarea.value = ''; textarea.focus(); };
  submitBtn.onclick = () => submitCodeAnswer(q);
}

function submitCodeAnswer(q) {
  const textarea = document.getElementById('code-textarea');
  const code     = textarea.value.trim();
  if (!code) {
    textarea.style.borderColor = '#ef4444';
    textarea.placeholder       = '⚠️ Please write your answer before submitting!';
    setTimeout(() => {
      textarea.style.borderColor = '';
      textarea.placeholder = '// Write your Java code here...';
    }, 2000);
    return;
  }

  const ans       = answers[currentIndex];
  ans.answered    = true;
  ans.userAnswer  = code;
  ans.correct     = false; // code_write: always show model answer, no auto-grade

  textarea.disabled = true;
  document.getElementById('btn-submit-code').disabled = true;

  const pill = document.getElementById(`qpill-${currentIndex}`);
  if (pill) {
    pill.classList.remove('active');
    pill.classList.add('skipped'); // neutral color for code write (submitted)
  }

  showFeedback('submitted', q, null);
  saveProgress();
}

// ─── FEEDBACK ─────────────────────────────────────────────────
function showFeedback(state, q, _unused) {
  const panel  = document.getElementById('feedback-panel');
  const header = document.getElementById('feedback-header');
  const icon   = document.getElementById('feedback-icon');
  const title  = document.getElementById('feedback-title');
  const expEl  = document.getElementById('explanation-text');
  const modelBlock = document.getElementById('model-answer-block');
  const modelPre   = document.getElementById('model-answer-pre');

  panel.style.display = 'block';
  header.className    = `feedback-header ${state}`;

  if (state === 'correct') {
    icon.textContent  = '🎉';
    title.textContent = 'Correct!';
  } else if (state === 'wrong') {
    icon.textContent  = '✗';
    title.textContent = 'Incorrect';
  } else {
    icon.textContent  = '📝';
    title.textContent = 'Answer Submitted — Review Model Answer';
  }

  expEl.textContent = q.explanation || 'No explanation provided.';

  if (q.type === 'code_write' && q.model_answer) {
    modelBlock.style.display = 'block';
    modelPre.textContent     = formatModelAnswer(q.model_answer);
  } else {
    modelBlock.style.display = 'none';
  }
}

function formatModelAnswer(raw) {
  // model_answer has \n as literal strings — unescape them
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '    ')
    .replace(/\\"/g, '"');
}

// ─── NAVIGATION ───────────────────────────────────────────────
function nextQuestion() {
  if (currentIndex < questions.length - 1) {
    renderQuestion(currentIndex + 1);
  } else {
    showResults();
  }
}

function prevQuestion() {
  if (currentIndex > 0) {
    renderQuestion(currentIndex - 1);
  }
}

function jumpToQuestion(idx) {
  renderQuestion(idx);
}

// ─── RESULTS ──────────────────────────────────────────────────
function showResults() {
  const total   = questions.length;
  const correct = answers.filter(a => a.answered && a.correct).length;
  const wrong   = answers.filter(a => a.answered && !a.correct && a.type !== 'code_write').length;
  const submitted = answers.filter(a => a.answered && questions[answers.indexOf(a)]?.type === 'code_write').length;
  const mcqWrong  = answers.filter((a, i) => a.answered && !a.correct && questions[i]?.type !== 'code_write').length;
  const unanswered = answers.filter(a => !a.answered).length;

  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

  // Emoji + message
  let badge, message;
  if (pct === 100) { badge = '🏆'; message = "Perfect score! You're ready to ace the exam!"; }
  else if (pct >= 80) { badge = '🎉'; message = "Excellent work! You have a strong grasp of Java OOP!"; }
  else if (pct >= 60) { badge = '👍'; message = "Good job! Review the explanations for missed questions."; }
  else if (pct >= 40) { badge = '📚'; message = "Keep studying! Focus on the questions you got wrong."; }
  else { badge = '💪'; message = "Don't give up! Review the lecture material and try again."; }

  document.getElementById('results-badge').textContent   = badge;
  document.getElementById('results-title').textContent   = 'Quiz Complete!';
  document.getElementById('results-message').textContent = message;
  document.getElementById('score-pct-big').textContent   = `${pct}%`;
  document.getElementById('score-fraction').textContent  = `${correct}/${total}`;
  document.getElementById('r-correct').textContent       = correct;
  document.getElementById('r-wrong').textContent         = mcqWrong;
  document.getElementById('r-skipped').textContent       = unanswered;

  // Ring animation
  const circumference = 2 * Math.PI * 52;
  const offset = circumference - (pct / 100) * circumference;
  const ring = document.getElementById('ring-fill');
  ring.style.strokeDasharray  = circumference;
  ring.style.strokeDashoffset = circumference; // reset
  // Add gradient defs
  const svg = ring.closest('svg');
  if (!svg.querySelector('defs')) {
    svg.insertAdjacentHTML('afterbegin', `
      <defs>
        <linearGradient id="scoreGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#3b82f6"/>
          <stop offset="100%" stop-color="#06b6d4"/>
        </linearGradient>
      </defs>
    `);
  }
  ring.style.stroke = 'url(#scoreGrad)';
  setTimeout(() => { ring.style.strokeDashoffset = offset; }, 100);

  // Breakdown by type
  const typeCounts = { concept: { correct: 0, total: 0 }, output: { correct: 0, total: 0 }, error: { correct: 0, total: 0 }, code: { correct: 0, total: 0 } };
  questions.forEach((q, i) => {
    const a = answers[i];
    const tkey = q.type === 'mcq_concept' ? 'concept' : q.type === 'mcq_output' ? 'output' : q.type === 'mcq_error' ? 'error' : 'code';
    typeCounts[tkey].total++;
    if (a.answered && a.correct) typeCounts[tkey].correct++;
  });

  const breakdown = document.getElementById('results-breakdown');
  const typeLabels = {
    concept: { label: 'Concept MCQ',      color: '#a78bfa' },
    output:  { label: 'Output Prediction', color: '#fbbf24' },
    error:   { label: 'Error Detection',   color: '#f87171' },
    code:    { label: 'Code Writing',      color: '#34d399' },
  };
  breakdown.innerHTML = Object.entries(typeCounts)
    .filter(([, v]) => v.total > 0)
    .map(([key, v]) => `
      <div class="breakdown-row">
        <span class="breakdown-label">
          <span class="breakdown-dot" style="background:${typeLabels[key].color}"></span>
          ${typeLabels[key].label}
        </span>
        <span class="breakdown-score">${v.correct} / ${v.total}</span>
      </div>
    `).join('');

  // Show / Hide flashcard review button
  const flashcardBtn = document.getElementById('btn-flashcard');
  if (flashcardBtn) {
    flashcardBtn.style.display = mcqWrong > 0 ? 'inline-flex' : 'none';
  }

  saveProgress();
  showPage('page-results');
}

// ─── HOME / RETRY ──────────────────────────────────────────────

// ─── DUAA TOAST — step-through, non-blocking ──────────────────
const _duaaVerses = [
  '«اللهم إني أسألك فهم النبيين، وحفظ المرسلين، والملائكة المقربين»',
  '«اللهم افتح عليّ فتوح العارفين بفضلك، واجعل لساني عامراً بذكرك، وقلبي بخشيتك»',
  '«اللهم لا سهل إلا ما جعلته سهلاً، وأنت تجعل الحزن إذا شئت سهلاً»'
];
const _arabicNums = ['١', '٢', '٣'];
let _duaaStep = 0;

function duaaNext() {
  const textEl   = document.getElementById('duaa-toast-text');
  const stepEl   = document.getElementById('duaa-step-label');
  const nextBtn  = document.getElementById('duaa-next-btn');
  if (!textEl) return;

  if (_duaaStep >= _duaaVerses.length - 1) {
    // Last step — close
    closeDuaaPopup();
    return;
  }

  // Fade out → update → fade in
  textEl.classList.add('fade-out');
  setTimeout(() => {
    _duaaStep++;
    textEl.textContent = _duaaVerses[_duaaStep];
    textEl.classList.remove('fade-out');

    // Update step label
    if (stepEl) stepEl.textContent = `${_arabicNums[_duaaStep]} / ٣`;

    // Update dot progress
    document.querySelectorAll('.duaa-dot').forEach((d, i) => {
      d.classList.toggle('active', i === _duaaStep);
    });

    // Change button text on last step
    if (nextBtn) {
      nextBtn.textContent = _duaaStep === _duaaVerses.length - 1
        ? 'آمين 🤍'
        : 'الدعاء التالي ←';
    }
  }, 230);
}

function closeDuaaPopup() {
  const toast = document.getElementById('duaa-toast');
  if (!toast) return;
  toast.classList.add('hidden');
  setTimeout(() => toast.remove(), 300);
}

// ─── NAVBAR TYPEWRITER ─────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const target = document.getElementById('nav-typewriter');
  const cursor = document.getElementById('nav-cursor');
  if (!target) return;

  const name   = 'Mazen Elsakka';
  let i = 0;

  function typeChar() {
    if (i < name.length) {
      target.textContent += name[i];
      i++;
      setTimeout(typeChar, i === 1 ? 600 : 80 + Math.random() * 40);
    } else {
      // Stop blinking cursor after done (keep it static)
      if (cursor) {
        setTimeout(() => { cursor.style.display = 'none'; }, 1800);
      }
    }
  }

  // Start after a short delay so the page settles first
  setTimeout(typeChar, 900);
});


function goHome() {
  showPage('page-landing');
  renderLanding();
}

function retryQuiz() {
  if (currentLecture) {
    clearProgress(currentLecture.id);
    startLectureExecution(currentLecture, null);
  }
}

// ─── HELPERS ──────────────────────────────────────────────────
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/**
 * Splits question text into plain text and code block.
 * Detects code by looking for newlines that contain Java-like syntax.
 */
function parseQuestionText(raw) {
  // If the question has a code snippet after a double newline, split it off
  const lines = raw.split('\n');
  const codeStartPatterns = [
    /^\s*(int|double|float|long|short|byte|char|boolean|String|public|private|class|import|for|while|do|if|else|switch|System|return|void)\b/,
    /^\s*[\{\}]/,
    /^\s*\/\//,
    /^\s*case\s+\d+/,
  ];

  let splitIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (codeStartPatterns.some(p => p.test(lines[i]))) {
      splitIdx = i;
      break;
    }
  }

  if (splitIdx > 0) {
    return {
      mainText: lines.slice(0, splitIdx).join('\n').trim(),
      codeText: lines.slice(splitIdx).join('\n').trim()
    };
  }
  return { mainText: raw.trim(), codeText: null };
}

function getTypeInfo(type) {
  switch (type) {
    case 'mcq_concept': return { label: 'Concept MCQ',    cls: 'type-mcq-concept' };
    case 'mcq_output':  return { label: 'Output MCQ',     cls: 'type-mcq-output'  };
    case 'mcq_error':   return { label: 'Error MCQ',      cls: 'type-mcq-error'   };
    case 'code_write':  return { label: 'Code Writing',   cls: 'type-code-write'  };
    default:            return { label: type,              cls: ''                 };
  }
}

function capitalize(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function escHtml(s) {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── LOCAL STORAGE PROGRESS ──────────────────────────────────
function saveProgress() {
  if (!currentLecture) return;
  const data = {
    score: score,
    total: questions.length,
    pct: questions.length ? Math.round((answers.filter(a => a.answered).length / questions.length) * 100) : 0,
    timestamp: Date.now(),
    answers: answers.map((ans, idx) => ({
      qId: questions[idx].id,
      answered: ans.answered,
      correct: ans.correct,
      skipped: ans.skipped,
      userAnswer: ans.userAnswer,
      flagged: !!ans.flagged
    }))
  };
  localStorage.setItem(`javaexam_prog_${currentLecture.id}`, JSON.stringify(data));
}

function loadProgress(lectureId) {
  const dataStr = localStorage.getItem(`javaexam_prog_${lectureId}`);
  if (!dataStr) return null;
  try {
    return JSON.parse(dataStr);
  } catch (e) {
    console.error("Failed to load progress from localStorage", e);
    return null;
  }
}

function clearProgress(lectureId) {
  localStorage.removeItem(`javaexam_prog_${lectureId}`);
}

// ─── FLAG SYSTEM ──────────────────────────────────────────────
function toggleFlag() {
  if (!currentLecture || currentIndex < 0 || currentIndex >= questions.length) return;
  const ans = answers[currentIndex];
  ans.flagged = !ans.flagged;
  
  // Update UI
  const btn = document.getElementById('btn-flag');
  if (btn) {
    btn.className = ans.flagged ? 'btn-flag flagged' : 'btn-flag';
  }
  
  const pill = document.getElementById(`qpill-${currentIndex}`);
  if (pill) {
    pill.classList.toggle('flagged', !!ans.flagged);
  }
  
  saveProgress();
}

function toggleFcFlag() {
  const currentFc = flashcardWrong[flashcardIndex];
  if (!currentFc) return;
  
  // Find original question index in lecture
  const originalIdx = questions.findIndex(q => q.id === currentFc.id);
  if (originalIdx !== -1) {
    answers[originalIdx].flagged = !answers[originalIdx].flagged;
    
    const fcFlagBtn = document.getElementById('fc-flag-btn');
    if (fcFlagBtn) {
      fcFlagBtn.classList.toggle('flagged', !!answers[originalIdx].flagged);
    }
    
    saveProgress();
  }
}

// ─── FLASHCARD REVIEW ───────────────────────────────────────────
function showFlashcards() {
  flashcardWrong = [];
  questions.forEach((q, idx) => {
    const ans = answers[idx];
    if (ans.answered && !ans.correct && q.type !== 'code_write') {
      flashcardWrong.push(q);
    }
  });
  
  if (flashcardWrong.length === 0) return;
  
  flashcardIndex = 0;
  flashcardFlipped = false;
  
  showPage('page-flashcards');
  renderFlashcard();
}

function renderFlashcard() {
  if (flashcardWrong.length === 0) return;
  
  const q = flashcardWrong[flashcardIndex];
  
  // Get flagging state
  const originalIdx = questions.findIndex(item => item.id === q.id);
  const flagged = originalIdx !== -1 ? !!answers[originalIdx].flagged : false;
  
  // Update flag button on card
  const fcFlagBtn = document.getElementById('fc-flag-btn');
  if (fcFlagBtn) {
    fcFlagBtn.className = flagged ? 'fc-flag-btn flagged' : 'fc-flag-btn';
  }
  
  // Progress & Counter
  document.getElementById('fc-counter').textContent = `${flashcardIndex + 1} / ${flashcardWrong.length}`;
  const pct = Math.round(((flashcardIndex + 1) / flashcardWrong.length) * 100);
  document.getElementById('fc-progress-fill').style.width = `${pct}%`;
  
  // Front face (Question)
  const card = document.getElementById('fc-card');
  card.classList.remove('flipped');
  flashcardFlipped = false;
  
  const { mainText, codeText } = parseQuestionText(q.question);
  document.getElementById('fc-q-text').textContent = mainText;
  
  const codeBlock = document.getElementById('fc-code-block');
  if (codeText) {
    codeBlock.style.display = 'block';
    codeBlock.textContent = codeText;
  } else {
    codeBlock.style.display = 'none';
  }
  
  // Back face (Correct Answer)
  const correctLetter = q.answer;
  const correctText = q.options[correctLetter] || '';
  document.getElementById('fc-answer-badge').textContent = `Option ${correctLetter.toUpperCase()}`;
  document.getElementById('fc-answer-text').textContent = correctText;
  document.getElementById('fc-explanation').textContent = q.explanation || 'No explanation provided.';
  
  // Dot Nav
  const dotNav = document.getElementById('fc-dot-nav');
  if (dotNav) {
    dotNav.innerHTML = '';
    flashcardWrong.forEach((_, idx) => {
      const dot = document.createElement('span');
      dot.className = idx === flashcardIndex ? 'fc-dot active' : 'fc-dot';
      dot.onclick = (e) => {
        e.stopPropagation(); // prevent card flip
        flashcardIndex = idx;
        renderFlashcard();
      };
      dotNav.appendChild(dot);
    });
  }
  
  // Nav buttons disabled status
  document.getElementById('fc-prev').disabled = flashcardIndex === 0;
  document.getElementById('fc-next').disabled = flashcardIndex === flashcardWrong.length - 1;
}

function flipFlashcard() {
  const card = document.getElementById('fc-card');
  if (!card) return;
  flashcardFlipped = !flashcardFlipped;
  card.classList.toggle('flipped', flashcardFlipped);
}

function nextFlashcard() {
  if (flashcardIndex < flashcardWrong.length - 1) {
    flashcardIndex++;
    renderFlashcard();
  }
}

function prevFlashcard() {
  if (flashcardIndex > 0) {
    flashcardIndex--;
    renderFlashcard();
  }
}

function closeFlashcards() {
  showPage('page-results');
}

