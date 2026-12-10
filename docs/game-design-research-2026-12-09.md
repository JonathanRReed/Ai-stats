# Game design research for AI Stats /play

As of 2026-12-09. Read-only research. Sources were accessed on 2026-12-09 unless a line says otherwise. Each citation such as [S12] links to the source list in section 6. A claim marked *unverified* means no page was read that shows it. A claim marked *secondary* means only a report or summary of the original was read.

## Answer

Across the courses, books and talks, a good small game comes from a few recurring rules:

- Every action gets clear, immediate feedback.
- Outcomes are graded, so partial knowledge earns partial credit.
- The player learns something true about a system.
- People share the same challenge.
- Missing a day costs little.

The three /play games already follow several of these: a hint wallet, "the next pairs are closer," and bullseye bands in Place the release. The largest gains are in six places:

- Turn every reveal into a lesson about the real data.
- Score by distance with a published formula.
- Make the daily set identical for everyone, with a share grid that shows closeness but not the answer.
- Keep streaks forgiving.
- Keep juice moderate and tied to the outcome.
- Test every change by watching five people play.

The ranked list is in section 4.

## 1. Principles that recur across sources

1. **Feedback after every decision.** Sid Meier: "The worst thing you can do is just move on" [S8]. Salen and Zimmerman define meaningful play as action and outcome being "discernable" and "integrated into the larger context of the game" [S11]. That wording is *secondary*; the book itself was not read. Swink calls the effects that sell an interaction "polish" [S35]. Kao and colleagues found that feedback works through competence and curiosity, and that feedback which hides the link between action and result can backfire [S39].

2. **Learning is the reward.** Koster's own early wording was "fun is the emotional response to learning," which he credits to Chris Crawford [S10]. That wording comes from a search snippet of his slides. In 2012 he added: "Maybe fun isn't 'learning,' it's 'being curious about life'" [S9]. Blow argues games are "biased toward revealing truth" [S16]. Research on guessing before seeing the answer finds that it improves later recall, even when the guess is wrong [S62]. That research was read as a *search snippet only*.

3. **Grade the outcome.** Make success depend on how well the player did. In a pre-registered experiment with 1,699 players, "Success dependence enhanced all motives, while amplification un- expectedly reduced them" [S39]. I checked this sentence on the page. The hyphen break is in the source. GeoGuessr-style scoring decays smoothly with distance [S51] [S52]. TimeGuessr keeps most points for a near miss on the year [S60]. Wits & Wagers rewards "educated guesses" over recall [S55].

4. **Decisions should be interesting, not obvious.** Meier says games are "a series of interesting decisions," and he names tradeoffs, risk and reward, and situational choices as the traits [S8] [S7]. He also says the frame fits rhythm and input-based puzzle games less well [S8]. That caveat matters for a one-tap higher-or-lower call.

5. **Challenge should match ability.** Chen, quoting Csikszentmihalyi: "If the challenge is higher than the ability, the activity becomes overwhelming and generates anxiety. If the challenge is lower than the ability, it provokes boredom" [S27]. Chen found that choices built into play extended sessions, and that frequent difficulty prompts "broke the player's Flow" [S27].

6. **Autonomy, competence and relatedness.** Ryan, Rigby and Przybylski: these three needs "independently predict enjoyment and future game play" [S21]. That is one paper, so it has no independent corroboration here.

7. **A shared puzzle drives the conversation.** Wardle: "It's something about the fact that it's one puzzle, and everybody is solving it" [S50]. I checked this on the page. The emoji grid let players "share that story really easily with others" without giving away the word [S47] [S49].

8. **Don't punish absence.** Zagal, Björk and Lewis call "Playing by Appointment" a dark pattern. They add: "The darkness of this pattern is nullified if completing appointments is not required for progression" [S22]. Hodent: "we should avoid punishing disengagement" [S26]. Her wording came through a summarizer and is near-verbatim. Broken streaks lower later engagement, and a way to repair them softens the drop [S30]. Duolingo says that "the fear of losing a streak could prevent learners from even attempting one" [S24].

9. **Playtest early and watch.** Fullerton: "design, test, and evaluate the results over and over again" and "ideas should be prototyped and playtested early" [S6]. MIT CMS.608 grades "rigorous use of the iterative design process" and responsiveness to testers, at 10 percent each per project. It does not grade fun [S2]. Valve's Portal postmortem says "playtest early and often" [S31].

## 2. Themes

### 2.1 University courses

- **MIT CMS.608 Game Design, Spring 2014, on OpenCourseWare** [S1] [S2]. It has audio lectures. The suggested readings are Brathwaite and Schreiber's *Challenges for Game Designers*, Fullerton's *Game Design Workshop*, Salen and Zimmerman's *Rules of Play*, and Costikyan and Davidson's *Tabletop Analog Game Design*. It is the most complete free course found. It covers non-digital games, which suit the turn-based /play games well.
- **CMU ETC Building Virtual Worlds.** Teams change and produce a new world every two weeks [S3]. Search snippets say Schell and Culyba teach it; that is *unverified*. No public syllabus was found.
- **Stanford CS 247G Design for Play**, taught by Christina Wodtke. It is a studio course: "few lectures and lots of activities," paper and digital games, rapid iteration and user research [S4] [S5]. Both are *search snippets only*. A summer 2026 run is listed [S5].
- **USC CTIN 484/489 and the NYU Game Center.** Syllabus PDFs and bulletins appeared in search results but would not load: a DNS error for USC and HTTP 503 for NYU. *Gap.*

What the courses share is a process: build fast, test with players, revise. MIT grades the process outright and does not grade fun [S2]. Their readings are the canon below.

### 2.2 The canon

- **Jesse Schell, *The Art of Game Design*.** The lens method asks one sharp question per lens. Two are verified only through notes and snippets:
  - Lens of Surprise: "What will surprise players when they play my game?" [S17]
  - Lens of Flow: "consider what is holding your player's focus" [S18]

  A reproduction of Lens 32, Meaningful Choices, asks whether the game offers the right number of choices and whether it has dominant strategies [S17]. This is *secondary*. Neither the lens deck nor the book text could be fetched: the CIRCA page failed TLS and the gitbook returned HTTP 401.
- **Raph Koster, *A Theory of Fun*.** The best-known line, "fun is just another word for learning," was *not seen verbatim* on any page. The closest verified wordings are in principle 2. Koster on dopamine: "It is a teaching signal to the brain" [S9].
- **Tracy Fullerton, *Game Design Workshop*, 5th edition, 2024 excerpt** [S6]. Playcentric design "focuses on involving the player in your design process from conception through completion." Designers should "construct a playable version of their idea immediately after brainstorming." The formal, dramatic and dynamic elements are *unverified* here.
- **Katie Salen and Eric Zimmerman, *Rules of Play*.** On meaningful play, see principle 1. That is *secondary*, and sources split on "discernable" versus "discernible." The definition of a game, "a system in which players engage in an artificial conflict, defined by rules, that results in a quantifiable outcome," is *unverified* here.
- **Sid Meier, GDC 2012, "Interesting Decisions"** [S7] [S8]. Quotes as reported by Leigh Alexander:
  - "Good decisions are situational."
  - "It's almost worth erring on the side of providing the player with too much information."

  He also says a third or more of attempted ideas get cut because they are not interesting enough [S8].
- **Will Wright.** Good games use simple rules to open a large "possibility space," and players learn to "sniff out" its size [S19]. This is *secondary*. No source tied it to mental models.
- **Shigeru Miyamoto, World 1-1.** He designed it so players "gradually and naturally understand what they're doing" [S12]. He put the first Goomba and the safe actions before the risky ones [S13]. The "no text" claim and the Eurogamer video itself are *unverified*; eurogamer.net refused the fetch.
- **Jonathan Blow and Marc ten Bosch** propose "a game design aesthetic that values looking for systems that express these truths in the cleanest possible way" [S15]. Blow says games can work as instruments "like telescopes or electron microscopes" [S16]. Read for AI Stats, the games are a way to see the real shape of the model market.
- **Bennett Foddy** at IndieCade: suffering "makes failure matter" and "makes success matter," and "Don't water down your games" [S14]. This is reported speech. The other side is the streak evidence in 2.3. A daily puzzle can be hard to solve. Losing a streak to a missed day should cost nothing.

### 2.3 Loops, motivation and ethics

- **Daniel Cook, "Loops and Arcs"** [S20]. A loop runs through the player's model, an action, the system's response, feedback, and an updated model. "Loops tend to deliver value through the act of being exercised." "An arc is a broken loop you exit immediately." Each /play round is a loop: the player's guess tests their mental model of the market. A one-off fact page is an arc. His skill atoms come from "The Chemistry of Game Design" [S32]; that is a *snippet only*, and the definitions were not read.
- **Core loop vs compulsion loop.** "The core loop is the chain of activities associated with the primary user flow." A compulsion loop is "a habitual, designed chain of activities that will be repeated to gain a neurochemical reward" [S28]. Kim traces the compulsion loop to Hopson in 2001, from operant conditioning [S28]. No sourced definition of "meta loop" was found. *Gap.*
- **Self-determination theory** [S21]. See principle 6. On the web, relatedness means shared results and shared puzzles. It does not need accounts.
- **Flow** [S27]. Chen's Traffic Light test: letting players choose extended play from 1 to 2 minutes up to 5 to 12, but choices offered too often reduced the player's control.
- **Dark patterns** [S22]. Definition: "a pattern used intentionally by a game creator to cause negative experiences for players that are against their best interests and happen without their consent." The paper sorts dark patterns into time, money and social capital. The paper's third author is Chris Lewis, not Lindley as the brief had it. Hodent: "A dark pattern describes a design with a purposely deceptive functionality that is not in users' best interest" [S26]. A 2020 DiGRA paper argues the dark-pattern frame is not productive. That paper was *not read*.
- **Near misses** [S25]. Clark and colleagues found that near misses are rated less pleasant than full misses, yet they raise the desire to play and activate brain regions that respond to wins. The idea is a slot-machine technique. A true distance readout is information. A fake or exaggerated "so close" is the gambling pattern. That distinction is *my inference*, not a finding of the paper.
- **Streaks.** For: Duolingo says learners who reach a 7-day streak are 3.6 times more likely to finish the course [S24]. Two freezes raised daily active learners by 0.38 percent [S24]. The Streak Wager raised Day-7 retention by 14 percent [S23]. These are company-reported and correlational. Against: broken streaks lower later engagement [S30]. Missing one day did not materially affect habit formation in Lally's study, while very inconsistent people did not form habits [S34]; that is UCL's summary, not the paper. Mobbin, after studying 859 streak designs, says freezes exist because "the fear of missing a day was working too well" [S29]. Mobbin is a vendor blog. *Conflict, irreducible as a general claim.* It points toward forgiving streaks.
- **Onboarding.** The verified pieces are Miyamoto's ordering [S12] [S13] and Valve's "watch your playtests" [S31]. Hodent's 2016 GDC onboarding talk [S33] was a *snippet only*.

### 2.4 Feel, juice and feedback

- **Steve Swink, *Game Feel*, chapter 1** [S35]. "Polish refers to any effect that artificially enhances interaction without changing the underlying simulation." Without polish "the player would find the experience less perceptually convincing and therefore less appealing." Swink's definition assumes real-time control. Applying it to turn-based guessing is *my inference*.
- **Jonasson and Purho, "Juice it or lose it," GDC Europe 2012** [S41]. The session promises "neat little tricks you can apply to any game to make it more satisfying to play."
- **Jan Willem Nijman, "The Art of Screenshake," 2013.** He takes a dull shooter through about 30 small changes [S42]. A university handout lists animation and sound, bigger explosions, permanence, a game-over screen and slow motion [S46]. That list is a *snippet*. The talk's venue is reported as both the Control Conference and INDIGO. *Unresolved*, and it does not matter for the decision.
- **The evidence on juice.**
  - Kao 2020, with 3,018 players [S37] [S38]: medium and high juiciness beat both none and extreme on all measures. This is *secondary*: two independent summaries agree.
  - Kao and colleagues 2024 [S39]: graded, success-dependent feedback raised motives. Stronger amplification lowered them, "possibly because the tested condition unintentionally impeded players' sense of agency." Curiosity was "the strongest enjoyment and only playtime predictor."
  - Hicks and colleagues define juicy design as "large amounts of audiovisual feedback" [S36].
  - Folmer Kelly's counter-talk argues heavy polish costs immersion [S43].
  - Overall: an inverted U. Some juice beats none. Extreme juice loses.
- **Accessibility.** WCAG 2.3.3, level AAA: "Motion animation triggered by interaction can be disabled, unless the animation is essential to the functionality or the information being conveyed" [S44]. The page lists `prefers-reduced-motion` techniques C39 and SCR40. Wordle's green and yellow are hard to tell apart for some color-blind players. Its high-contrast mode swaps them for orange and blue, but the mode is buried in settings [S45] [S63].
- **Skill expression in a one-minute game.** No primary source was found. Graded scoring, a high ceiling and room for a standout play are *design hypotheses*. They rest only on the outcome-dependence finding [S39] and the estimation scoring in 2.6.

### 2.5 Daily games, sharing and retention

- **Wordle.** "I just wanted a game that was just three minutes of your time a day, and that's it" [S47]. A player in New Zealand made the grid by hand, and Wardle then built it in [S48] [S50]. The grid has "this really beautiful, simple aesthetic," and it "kind of became a club that you're either part of or not part of" [S47]. There were no ads, no push notifications and no endless play [S48] [S49]. "I like giving it away for free — part of the point is it's free" [S50]; the dash is Wardle's, quoted verbatim.
- **NYT Games.**
  - Jonathan Knight in 2023: "we're pretty focused on driving people to create New York Times accounts … so that they can capture their stats and streaks" [S53]. This is historical, from 2023.
  - Knight: "It's one a day—you put it down and come back tomorrow. It fits into your life" [S54].
  - Wordle shows Played, Win %, Current Streak, Max Streak and a guess distribution, and archive play counts toward stats [S63]. This is a help-page *snippet*.
  - Wyna Liu on Connections: "If it's too easy, it's hard to feel like you've accomplished something" [S57]. In November 2026 she described building a week of boards about three weeks ahead, with difficulty that feels different to each player [S59].
  - No NYT source was found on rising difficulty across the week. *Gap.*
- **Higher Lower Game.** It started as an agency side project in December 2015 and passed six million downloads [S58]. The agency's page names no creator, so "Ben Cutmore" is *unverified*.

### 2.6 Scoring and estimation games

- **GeoGuessr.** It awards up to 5,000 points per round. The official formula was *not found*, and the guides conflict on the full-marks radius: 25, 150 or 250 meters. Epoch's GeoBench gives full marks within a small threshold, then "an exponential decay formula" [S51]. A public replication uses `5000 * exp(-d / 1492.7)` with d in kilometers [S52]. *Conflicted* as a statement about GeoGuessr itself. Usable as a pattern.
- **TimeGuessr** [S60] scores the year and the place out of 5,000 each. Observed year scores: exact gives 5,000, 3 years off gives 4,600, and 5 years off gives 3,900. The place score falls fast, and a guess on the wrong continent earns about 12. A near miss keeps most of the points.
- **Globle.** "The hotter the color, the closer you are to the answer!" [S61]. Its creator called it "a Wordle with another gimmick" [S61].
- **Wits & Wagers.** "Other trivia games can make you feel like you're taking an academic test." The game "rewards you for making educated guesses, for knowing the interests of your friends (being social), and for making smart bets (managing risk)" [S55].
- **Calibration practice.** Clearer Thinking's tool, commissioned by Open Philanthropy, trains judgment on questions with known answers and gives immediate feedback [S56].

**Why estimation beats recall.** A recall quiz scores zero for anyone who doesn't know the answer. Estimation gives a player with partial knowledge a defensible guess and a graded result. The reveal then corrects their mental model [S55] [S62] [S39]. That combination is an inference from these sources, not a finding of one study.

## 3. Constraints that shape the recommendations

- **No accounts, and no data sent from the browser.** The site can't show "62 percent of players got this," and it can't run A/B tests. Lane A suggested showing the share of players who got each puzzle right; that idea is rejected for this reason. Measurement has to come from three places:
  - moderated playtests;
  - offline simulation against the shipped dataset;
  - the host's server-side request counts for distinct URLs, such as a puzzle-number link in share text. The request counts work only if the host keeps those logs, which I did not check.
- **The brand is evidence-first.** Every reveal should show the real Artificial Analysis numbers and link to the model's page. The scoring formula should be published on the page, the same way /play already says that "answers ship with the page."
- **No dark patterns.** See the guardrails at the end of section 4.

## 4. Applied to AI Stats: ranked recommendations

The ranking weighs the strength of the evidence, the fit with the brand, and the effort. For each item, "Now" describes what the code does today.

**1. Make every reveal a lesson about the real data.**
- **What.** After each answer, draw the error on the chart: a line from the guess to the true position. Show both exact values and one sourced fact, such as "3 points below its lab's previous release." Link to the model's page.
- **Per game.**
  - Higher or lower: show the gap, which `gapBetween` already computes.
  - Name the dot: after the game ends, label the nearest dots.
  - Place the release: show the lab's earlier releases as ticks, the same data as `earlierFromLab`.
- **Why.** Meier's "worst thing you can do is just move on" [S8]. Discernable outcomes [S11]. Learning as the reward [S9] [S10]. Guessing before the reveal [S62]. Games as instruments that reveal truth [S16].
- **Measure.** In playtests, ask players one recall question a minute after a round, for example "about what does X cost per task?" Use the host's request counts for model-page arrivals from /play, if available.

**2. Score by distance with a published, forgiving formula.**
- **What.** In Place the release and any distance-scored daily round, use points that decay smoothly with error, with a plateau for full marks:
  - Full marks within ±1 Index point, which matches the current "Bullseye, within one point."
  - Beyond that, `round(1000 * exp(-(err - 1) / k))`.
  - Tune k on the dataset so that always guessing the median scores about 300 to 400 and an informed guess scores well above that.
  - Show the formula under "How to play."
- **Why.** GeoGuessr-style decay with a plateau [S51] [S52]. TimeGuessr's near-miss credit [S60]. Wits & Wagers' educated guesses [S55]. Success-dependent feedback raised motives [S39].
- **Measure.** Offline: simulate naive strategies (random, always the median, the lab's last score) over the past 90 days of the archive. The formula works if the score spread between naive and informed play is wide and stable from day to day.

**3. Make the daily set identical for everyone, and share closeness without the answer.**
- **What.** One numbered set per UTC day. The share text has the puzzle number, one row of closeness blocks per round, the total, and a short URL with the puzzle number. It never names a model, a value or a lab.
  - The blocks are distance bands: bullseye, close, off, far.
  - Each band gets a distinct symbol as well as a color, so it does not depend on color alone.
- **Why.** "One puzzle, and everybody is solving it" [S50]. A grid that tells the player's story without spoilers [S47] [S49]. Relatedness [S21].
- **Measure.** Server-side arrivals on puzzle-number URLs. In playtests, check whether a player can read a friend's grid without explanation.

**4. Keep streaks forgiving.**
- **What.**
  - Earn freezes by playing, never by paying, and apply them automatically.
  - Any one finished daily game keeps the day alive.
  - Show Max Streak next to Current Streak, so a break doesn't erase the record.
  - Write no guilt copy, such as "Don't lose your streak!"
  - Keep the archive and endless mode always open.
  - Archive play counts in the player's stats but not toward the streak, so a missed day costs nothing that matters. This trims NYT's model, where archive play counts toward stats [S63].
- **Why.** Playing by Appointment is dark only when progress depends on it [S22]. "Avoid punishing disengagement" [S26]. Repair softens the drop after a broken streak [S30]. Fear of losing a streak deters starting one [S24]. One missed day does not break habit formation [S34].
- **Measure.** In playtests, ask "did you feel you had to come back tomorrow?" and "how did a missed day feel?" A good result is that players want to return and nobody feels obliged.

**5. Keep juice moderate, tied to the outcome, and quiet when asked.**
- **What.**
  - Scale the effect to the result: a small pulse for "close," a fuller one for a bullseye, and a plain settle for a miss.
  - Count the score up over about 400 ms.
  - Under `prefers-reduced-motion`, swap motion for a static state change.
  - Every result carries text, a number and a symbol, so nothing depends on color or motion alone.
  - No confetti, and no screenshake on a data site.
  - The existing `play-bump` on the streak counter is the right scale.
- **Why.** Medium beats none and extreme [S37] [S38]. Amplification lowered motives and success-dependence raised them [S39]. WCAG 2.3.3 [S44]. Wordle's color problem [S45].
- **Measure.** In playtests, ask players to say what just happened after each result. Test with reduced motion turned on and with a color-blindness simulation.

**6. Add a confidence call to Higher or lower.**
- **What.** Optionally, the player marks each call "sure." A sure correct call is worth 2, and a sure wrong call ends the run as usual. The run summary reports calibration, for example "your sure calls were right 9 of 10 times." Also drop pairs whose gap is too big to be a real decision. The tiering already does part of this.
- **Why.** A risk-and-reward tradeoff makes a binary call into an interesting decision [S8]. Smart bets [S55]. Calibration practice [S56]. Meier's warning that input-style puzzles fit his frame less well [S8] is the case for adding this choice.
- **Measure.** Offline: check that the pair generator never offers a pair whose gap exceeds the current tier. In playtests, see whether players use "sure" with thought or ignore it.

**7. Let players challenge a friend in endless mode with seeded links.**
- **What.** A "Challenge a friend" link encodes the run's seed, which the game already stores, so the friend plays the same pair sequence. Both scores stay local, and nothing goes to a server.
- **Why.** Relatedness without accounts [S21]. A shared challenge [S50].
- **Measure.** Server-side arrivals on seed URLs.

**8. Ramp difficulty inside the daily set, and keep it steady across days.**
- **What.** Order each day's rounds from easier to harder. Before release, score every day in the next week offline on dot density near the target, the gap size and the clue strength, and reject outliers. Have one or two people play the week ahead.
- **Why.** Flow [S27]. Liu building boards weeks ahead and judging difficulty [S57] [S59].
- **Measure.** The spread of the simulated informed-player score across days, which should be narrow. Note in a log any playtester who found a day unfair.

**9. Teach by the first round, not by a modal.**
- **What.** On a browser with no /play history, the first endless pair has a large gap and the first Place round shows one example. The "How to play" details stay collapsed. Don't add a tutorial overlay.
- **Why.** Miyamoto's safe-first ordering [S12] [S13]. Valve: watch playtests [S31].
- **Measure.** In playtests, measure the time to the first guess and how many players open "How to play."

**10. Run a standing five-person playtest.**
- **What.** Before each major /play change, watch three to five people play without help. Note where they hesitate, misread or quit. Change one thing and repeat. Keep a short log.
- **Why.** Fullerton [S6]. MIT grades iteration [S2]. Valve [S31]. Meier cuts a third of his ideas [S8].
- **Measure.** The log itself: the issues found per session should fall over rounds.

**11. Name the dot: let the player choose which clue to open.**
- **What.** After a miss, offer two closed clues and let the player pick one. Show hot and cold as an arrow and a distance on the chart, not by color alone.
- **Why.** Meaningful choice [S17]. Autonomy [S21]. Globle's closeness feedback [S61].
- **Measure.** Playtests: do players pick on purpose, and does the average number of guesses hold steady?

**Ethics guardrails.** Treat these as rules, not ranked items.

- Show the true error. Never use "so close!" copy for a result outside the close band, and never randomize how close a result looks [S25] [S22].
- No timed rewards that expire, no countdown pressure, and no loss copy [S22] [S26].
- Never sell or gate freezes.
- No variable or random bonus rewards. Scores come only from accuracy [S28] [S25].
- Archive play is always available, and its rules are stated [S22].

## 5. Research status

**Stop reason.** Budget exhausted on all four lanes: A used 16 of 16 sources, B 16 of 16, C 11 of 12 and D 16 of 16. My own checks added 9 sources. Lanes B and C shared one source, Cook's "Chemistry". The total is 67 unique sources against a budget of 70. Section 6 lists 64 of them, and the report cites 62 of those. Three are left out of section 6 because they added nothing usable: a personal lens notes page, an unreachable USC syllabus PDF, and Chen's flow mission statement, which repeats S27. Two of my fetch attempts failed: the Schell lens pages and the CIRCA wiki.

**Threshold.** The threshold was: every decision-critical claim has one primary or first-party source, plus corroboration where it exists, or else it is marked. Status: met for 14 of 18 decision-critical claims. Two are secondary only, one is conflicted and one is unverified. See the table below.

| # | Decision-critical claim | Status | Sources |
|---|---|---|---|
| D1 | Meier: games are a series of interesting decisions, and every decision needs acknowledgment | verified-historical; GDC abstract plus a press report, checked | S7, S8 |
| D2 | Fullerton: prototype and playtest early, then iterate | verified, the author's own text | S6, S2 |
| D3 | Meaningful play is discernable and integrated | secondary | S11 |
| D4 | Autonomy, competence and relatedness predict enjoyment and future play | verified, single study | S21 |
| D5 | Challenge above ability gives anxiety, below gives boredom | verified via Chen | S27 |
| D6 | Zagal: dark-pattern definition, and Playing by Appointment nullified when not required | verified primary | S22 |
| D7 | Hodent: avoid punishing disengagement | verified, near-verbatim | S26 |
| D8 | Broken streaks lower engagement, and repair softens it | verified via university summary | S30, S24 |
| D9 | Duolingo: fear of losing a streak deters; two freezes raised daily actives 0.38% | verified, first-party claim | S24 |
| D10 | Success-dependence enhanced motives, and amplification reduced them | verified, checked on page | S39 |
| D11 | Medium and high juice beat none and extreme | secondary, two summaries | S37, S38 |
| D12 | WCAG 2.3.3 text | verified primary, checked | S44 |
| D13 | Wardle credits one shared puzzle | verified, checked | S50, S47 |
| D14 | The grid shares the story without the answer | verified | S47, S49 |
| D15 | GeoGuessr's exact decay formula | conflicted, replications only | S51, S52 |
| D16 | Guessing first improves recall | unverified, snippet | S62 |
| D17 | Near misses raise the urge to play | verified, abstract | S25 |
| D18 | Wordle's colors fail some color-blind players; high-contrast mode exists | verified | S45, S63 |

**Citation coverage.**
- Decision-critical claims: 18 of 18 are cited, and 14 of 18 are verified at the level stated.
- Across the four lane ledgers: 96 claims were recorded and 70 were verified. By lane: A, 14 of 23; B, 24 of 32; C, 16 of 21, of which 2 are abstract-level; D, 16 of 20. The rest are unverified or conflicted.
- Every claim in sections 1 and 2 of this report carries a citation or an explicit unverified mark.

**Quote fidelity.** I checked these quotes on the page: Kao 2024, Wardle on TechCrunch and in the GDC report, Meier, Knight, and WCAG. Many other quotes reached the lanes through a fetch tool's extract. Read them as near-verbatim.

**Gaps, with their effect on the decision.**
- Schell's lens questions, *Rules of Play* and *A Theory of Fun* were not read in the primary text. Low effect: their ideas have other support.
- No course pages from USC, NYU or Stanford were read in full. Low effect.
- The official GeoGuessr formula was not found. Low effect: recommendation 2 tunes its own constant.
- No source covers NYT difficulty by weekday or the design of archives and freezes. Medium effect on recommendations 4 and 8; those parts rest on inference.
- The Eurogamer Miyamoto video, Hodent's onboarding talk and Nijman's talk video were not watched. Low effect.
- The pretesting-effect research is a snippet only. Medium effect on the "why" of recommendation 1. That recommendation still stands on Meier and the brand.
- No source was found for "meta loop" or for skill expression in short games. Low effect.

## 6. Sources

Accessed 2026-12-09. Status values: **fetched** means the page was read; **snippet** means only search results were seen; **secondary** means the page reports someone else's work.

| ID | Source | Date | Status |
|---|---|---|---|
| S1 | [MIT OCW, CMS.608 Game Design](https://ocw.mit.edu/courses/cms-608-game-design-spring-2014/) | Spring 2014 | fetched |
| S2 | [MIT OCW, CMS.608 syllabus](https://ocw.mit.edu/courses/cms-608-game-design-spring-2014/pages/syllabus/) | Spring 2014 | fetched |
| S3 | [CMU News, Building Virtual Worlds](https://www.cmu.edu/news/stories/archives/2020/august/signature-course-building-virtual-worlds.html) | 2020-08-24 | fetched |
| S4 | [Stanford Bulletin, CS 247G Design for Play](https://bulletin.stanford.edu/course/cs-247g) | undated | snippet |
| S5 | [Stanford Summer, Design for Play](https://summer.stanford.edu/courses/creativity-and-design/design-play) | 2026 listing | snippet |
| S6 | [Fullerton, Game Design Workshop 5th ed. excerpt, Game Developer](https://gamedeveloper.com/design/book-excerpt-game-design-workshop) | 2024-04-18 | fetched |
| S7 | [Meier, "Interesting Decisions," GDC Vault](https://gdcvault.com/play/1015756/Interesting) | 2012 | fetched, abstract |
| S8 | [Alexander, "Sid Meier on how to see games as sets of interesting decisions," Game Developer](https://gamedeveloper.com/design/gdc-2012-sid-meier-on-how-to-see-games-as-sets-of-interesting-decisions) | 2012-03-07 | fetched, checked, secondary |
| S9 | [Alexander, "Raph Koster's Theory of Fun ten years on," Game Developer](https://gamedeveloper.com/design/raph-koster-s-theory-of-fun-ten-years-on) | 2012-10-09 | fetched, secondary |
| S10 | [Koster, "Theory of Fun 10 Years Later," slides](https://www.raphkoster.com/wp-content/uploads/2026/07/Theory-of-Fun-10-Years-Later.pdf) | 2012 talk | snippet; file over 10 MB |
| S11 | [Wikipedia, "Meaningful play"](https://en.wikipedia.org/wiki/Meaningful_play) | undated | fetched, secondary |
| S12 | [Kerr, "How Miyamoto built World 1-1," Game Developer](https://gamedeveloper.com/design/how-miyamoto-built-i-super-mario-bros-i-legendary-world-1-1) | 2015-09-08 | fetched, secondary |
| S13 | [AV Club, Miyamoto on Super Mario Bros.' first level](https://www.avclub.com/shigeru-miyamoto-explains-the-making-of-super-mario-bro-1798284041) | 2015-09-08 | fetched, secondary |
| S14 | [Sheffield, "The benefits of making your players suffer," Game Developer](https://gamedeveloper.com/design/the-benefits-of-making-your-players-suffer-and-maybe-throw-up-) | 2012-10-05 | fetched, secondary |
| S15 | [ten Bosch, "Designing to Reveal the Nature of the Universe"](https://marctenbosch.com/news/2011/11/designing-to-reveal-the-nature-of-the-universe/) | 2011-11-03 | fetched |
| S16 | [Blow, "Truth in Game Design," GDC Vault](https://gdcvault.com/play/1014982/contactUs) | 2011 | fetched, abstract |
| S17 | [CIRCA wiki, The Art of Game Design lenses](https://circa.cs.ualberta.ca/index.php/CIRCA:The_Art_of_Game_Design_-_Jesse_Schell) | undated | snippet; fetch failed TLS |
| S18 | [Level design notes citing Schell, A Book of Lenses](https://methods-and-tools-for-level-design.netlify.app/lenses) | undated | fetched, secondary |
| S19 | [Game Developer, Will Wright "Dynamics for Designers," GDC 2003](https://gamedeveloper.com/design/video-will-wright-s-dynamics-for-designers-from-gdc-2003) | 2003 talk | snippet |
| S20 | [Cook, "Loops and Arcs," Lost Garden](https://lostgarden.com/2012/04/30/loops-and-arcs/) | 2012-04-30 | fetched |
| S21 | [Ryan, Rigby, Przybylski, "The Motivational Pull of Video Games"](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) | 2006 | fetched |
| S22 | [Zagal, Björk, Lewis, "Dark Patterns in the Design of Games," FDG](https://gup.ub.gu.se/file/101018) | 2013 | fetched |
| S23 | [Duolingo, "How streaks keep Duolingo learners committed"](https://blog.duolingo.com/how-streaks-keep-duolingo-learners-committed-to-their-language-goals) | 2017-05-10 | fetched, first-party |
| S24 | [Mansur, "How the Duolingo streak builds habit"](https://blog.duolingo.com/how-duolingo-streak-builds-habit) | 2022-01-31 | fetched, first-party |
| S25 | [Clark et al., "Gambling near-misses enhance motivation to gamble," Neuron](https://europepmc.org/articles/PMC2658737) | 2009-02-12 | fetched, abstract |
| S26 | [Hodent, "Ethics in the videogame industry," Game Developer](https://www.gamedeveloper.com/business/ethics-in-the-videogame-industry-a-mythbusting-and-scientific-approach) | 2019-12-20 | fetched |
| S27 | [Chen, "Flow in Games," MFA thesis, USC](https://www.jenovachen.com/flowingames/Flow_in_games_final.pdf) | 2006 | fetched |
| S28 | [Kim, "The compulsion loop explained," GameAnalytics](https://www.gameanalytics.com/blog/the-compulsion-loop-explained) | updated 2025-03-21 | fetched |
| S29 | [Mobbin, "Streaks are about losing: a study of 859 streak designs"](https://mobbin.com/blog/streaks-are-about-losing-a-study-of-859-streak-designs) | 2026-09-03 | fetched, secondary |
| S30 | [CU Boulder, Silverman and Barasch, "On or Off Track"](https://www.colorado.edu/business/faculty-research/2023/04/19/or-track-how-broken-streaks-affect-consumer-decisions) | 2023-04 | fetched, summary of a journal paper |
| S31 | [Swift and Wolpaw, Portal postmortem, GDC 2008](https://cdn.fastly.steamstatic.com/apps/valve/2008/GDC2008_PortalPostMortem.pdf) | 2008 | fetched |
| S32 | [Cook, "The Chemistry of Game Design," Game Developer](https://www.gamedeveloper.com/pc/feature-the-chemistry-of-game-design-) | 2007-07-19 | snippet |
| S33 | [Hodent, "The Gamer's Brain, Part 2," GDC 2016](https://classcentral.com/classroom/youtube-the-gamer-s-brain-part-2-ux-of-onboarding-and-player-engagement-158058/642ff5042be47) | 2016 | snippet |
| S34 | [UCL News, "How long does it take to form a habit?" on Lally et al.](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit) | 2009 | snippet |
| S35 | [Swink, Game Feel, chapter 1, course-hosted copy](https://puccjogos.github.io/balanceamento-2017-1s/materiais/GameFeel_Chap1.pdf) | 2008 | fetched |
| S36 | [Hicks et al., "Good Game Feel," DiGRA](https://dl.digra.org/index.php/dl/article/view/936) | 2018 | fetched, abstract |
| S37 | [Improbable Research on Kao 2020, "The effects of juiciness in an action RPG"](https://www.goodreads.com/author_blog_posts/19932694-the-effects-of-juiciness-in-an-action-rpg-new-study) | 2020 | fetched, secondary |
| S38 | [Impact feedback study citing Kao 2020, arXiv 2208.06155](https://arxiv.org/pdf/2208.06155) | 2022 | snippet, secondary |
| S39 | [Kao et al., "How does juicy game feedback motivate?," CHI 2024](https://spiral.imperial.ac.uk/entities/publication/253c32f5-d124-4a23-88b5-9aaaf114608d) | 2024-05 | fetched, checked |
| S40 | [Fabre et al., "Juicy Text," arXiv 2512.13695](https://arxiv.org/html/2512.13695) | 2025-11-03 | fetched, secondary |
| S41 | [Jonasson and Purho, "Juice it or lose it," GDC Vault](https://gdcvault.com/play/1016487/Juice-It-or-Lose) | 2012 | fetched, description |
| S42 | [Game Developer on Nijman's screenshake talk](https://gamedeveloper.com/design/vlambeer-co-founder-shares-advice-on-building-better-action-games) | 2014-01-02 | fetched, secondary |
| S43 | [Game Developer on Kelly, "Don't Juice It or Lose It"](https://gamedeveloper.com/design/video-indies-resist-the-urge-to-juice-it-or-lose-it-) | about 2014 | fetched |
| S44 | [W3C, Understanding WCAG 2.3.3 Animation from Interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) | WCAG 2.2 | fetched, checked |
| S45 | [Fischer, "These 2 Wordle colors undermine color-blind inclusion"](https://billfischer.substack.com/p/these-2-wordle-colors-undermine-color) | 2024-06-25 | fetched, opinion |
| S46 | [University of Bayreuth, Game Feel handout](https://medienwissenschaft.uni-bayreuth.de/wp-content/uploads/GxD-10-Game-Feel.pdf) | undated | snippet |
| S47 | [McAloon, "Josh Wardle reflects on Wordle's success," Game Developer](https://www.gamedeveloper.com/marketing/josh-wardle-reflects-on-the-the-unconventional-road-to-wordle-s-success) | 2022-03-25 | fetched, checked |
| S48 | [RNZ, "Josh Wardle: the power of Wordle"](https://www.rnz.co.nz/national/programmes/the-weekend/audio/2018826546/josh-wardle-the-power-of-wordle) | 2022-01-08 | fetched |
| S49 | [Vick, "How Wordle's creator feels about selling his viral game," TIME](https://time.com/6143715/wordle-sale-josh-wardle-interview) | 2022-02-01 | fetched |
| S50 | [TechCrunch, "Wordle founder Josh Wardle on going viral"](https://techcrunch.com/?p=2256733) | 2022-01-12 | fetched, checked |
| S51 | [Epoch AI, GeoBench](https://epoch.ai/benchmarks/geobench) | undated | fetched |
| S52 | [OSV-5M PLONK demo source, geoscore](https://huggingface.co/spaces/osv5m/plonk/raw/main/app.py) | undated | fetched, third party |
| S53 | [Press Gazette, NYT Games and subscriptions](https://www.pressgazette.co.uk/north-america/new-york-times-games-puzzles-wordle-subscriptions/) | 2023-03-23 | fetched, checked |
| S54 | [Bostonia, "Everybody Is a Gamer"](https://www.bu.edu/articles/2024/everybody-is-a-gamer/) | 2024-08-07 | fetched |
| S55 | [Crapuchettes, "Wits and Wagers," LessWrong mirror](https://www.greaterwrong.com/posts/C7KXC2eRZxmsNf2Mr/wits-and-wagers) | 2009-08-05 | fetched |
| S56 | [Clearer Thinking, calibration tool](https://www.clearerthinking.org/post/2019/10/16/practice-making-accurate-predictions-with-our-new-tool) | 2019-10-16 | fetched |
| S57 | [NYU Tisch ITP, Wyna Liu interview](https://tisch.nyu.edu/itp/news/fall-2024/connecting-with-the-editor-of-connections--wyna-liu--14) | 2024-10-03 | fetched |
| S58 | [Code Computerlove, The Higher Lower Game](https://www.codecomputerlove.com/digital-agency-work/the-higher-lower-game-app-innovation) | undated | fetched, first-party |
| S59 | [Harvard Crimson, Connections night in Boston](https://www.thecrimson.com/article/2026/11/24/nyt-connections-night-boston/) | 2026-11-24 | fetched |
| S60 | [Gigazine, TimeGuessr hands-on](https://gigazine.net/gsc_news/en/20230821-timeguessr) | 2023-08-21 | fetched |
| S61 | [hey.gg, interview with Globle's creator](https://hey.gg/blog/trainwrecklabs) | 2024-01-16 | fetched |
| S62 | [Richland, Kornell, Kao, pretesting effect](https://learninglab.uchicago.edu/Pre-Testing_files/RichlandKornellKao.pdf) | 2009 | snippet |
| S63 | [NYT Help Center, Wordle](https://thenewyorktimeshelpcenter.helpjuice.com/360011158491-New-York-Times-Games/24611727334932-Wordle) | undated | snippet |
| S64 | [Lally et al. 2010, BPS Research Digest summary](https://bps.org.uk/research-digest/how-form-habit) | undated | snippet, corroborates S34 |

S40 and S64 are corroboration only, and the report cites neither in its text.

## 7. Reading and watching list for Jonathan

This list is ordered by value for the /play games.

1. **Zagal, Björk, Lewis, "Dark Patterns in the Design of Games," 2013** [S22]. Short and free. It is the ethics checklist for streaks and dailies.
2. **Kao et al., "How does juicy game feedback motivate?," CHI 2024** [S39]. The best current evidence on how much juice to use and why.
3. **Daniel Cook, "Loops and Arcs"** [S20]. A free essay that gives a clear way to think about each /play round.
4. **Josh Wardle's GDC 2022 talk, via the Game Developer report** [S47], plus the TechCrunch interview [S50]. Daily cadence and sharing, from the source.
5. **Sid Meier, "Interesting Decisions," GDC 2012** [S7], with the report [S8]. Use it as a test for every round.
6. **Tracy Fullerton, *Game Design Workshop*, 5th edition** [S6]. The book on the playtesting process. It is a reading for MIT CMS.608.
7. **MIT OCW CMS.608** [S1]. A free course with audio lectures and the syllabus [S2].
8. **Jenova Chen, "Flow in Games"** [S27]. A free thesis on difficulty and player choice.
9. **Steve Swink, *Game Feel*, chapter 1** [S35]. What polish means.
10. **"Juice it or lose it"** [S41] and **"The Art of Screenshake"** [S42]. Watch both, then read the Kelly counterpoint [S43]. Keep 2 and 9 in mind while watching: a data site needs less juice than a shooter.
11. **Duolingo's streak posts** [S24] [S23] and the **Silverman and Barasch summary** [S30]. The two sides of the streak evidence.
12. **Ryan, Rigby and Przybylski 2006** [S21]. The motivation model behind autonomy, competence and relatedness.
13. **Jesse Schell, *The Art of Game Design*.** A lens per question, useful in design reviews. No primary page was fetched.
14. **Raph Koster, *A Theory of Fun*,** with the ten-years-on talk [S9].
15. **Salen and Zimmerman, *Rules of Play*.** Read the chapter on meaningful play.
16. **Blow and ten Bosch, "Designing to Reveal the Nature of the Universe"** [S15]. The closest match to an evidence-first game.
17. **Valve's Portal postmortem** [S31]. A short deck on playtesting.
18. **Celia Hodent's ethics article** [S26] and *The Gamer's Brain*.
