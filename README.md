# QuickCheckLearningEnvironment

QuickCheck Learning Environment

## Running the application locally

The application consists of a frontend, a Node.js backend, and Docker containers for executing QuickCheck and FitSpec.

### Prerequisites

Make sure the following software is installed:

- Docker Desktop
- Node.js
- Python 3

### 1. Start Docker Desktop

Open Docker Desktop and wait until the Docker engine is running.

You can verify this in PowerShell:

```powershell
docker info
```

### 2. Build the Docker images (first-time setup)

The application uses two Docker images to execute Haskell code:

- `specification-lab-quickcheck:prod-test` — runs QuickCheck properties.
- `specification-lab-fitspec:prod-test` — runs FitSpec for completeness, minimality and coverage.

When running the project for the first time, these images must be built locally from the Dockerfiles included in the repository.

Open PowerShell in the project root and run:

```powershell
docker build -t specification-lab-quickcheck:prod-test -f deploy/Dockerfile.quickcheck.prod-test .
docker build -t specification-lab-fitspec:prod-test -f deploy/Dockerfile.fitspec.prod-test .
```


Verify that the images were created:

```powershell
docker images
```

You should see both images in the output.

**Important:** The image names and tags must match those configured in `backend/server.js` and the coverage checker. If the backend uses `:local` rather than `:prod-test`, either update the backend configuration or build the images with the corresponding tags.

You only need to rebuild the images when setting up the project for the first time or after changing the Dockerfiles or their dependencies.

### 3. Start the backend (Node.js)

Once the Docker images have been built, start the backend:

```powershell
node .\backend\server.js
```

The backend runs at:

http://localhost:3001

Keep this terminal running.

Continue with the frontend setup described in the next section.

### 4. Start the frontend (Python)

Open a **second terminal** and run:

```powershell
cd "..\QuickCheckLearningEnvironment\frontend"
python -m http.server 5500
```

Alternatively, if `python` is not recognized:

```powershell
py -m http.server 5500
```

Keep this terminal running.

### 5. Open the application

Open your browser and navigate to:

**http://localhost:5500**

You can now use the learning environment to run QuickCheck and FitSpec exercises.

### 6. Stop the application

Press `Ctrl+C` in both terminals to stop the backend and frontend servers.

You can then close Docker Desktop.

## Troubleshooting

**Cannot reach the backend at http://localhost:3001**

Make sure the Node.js backend is running in the first terminal and Docker Desktop is started.

**Docker image not found**

Check the available Docker images:

```powershell
docker images
```

The backend should reference existing QuickCheck and FitSpec images, such as:

- `specification-lab-quickcheck:prod-test`
- `specification-lab-fitspec:prod-test`

**Port already in use**

Check whether another frontend or backend server is already running. Stop the previous process before starting a new one.

## Student workflow

Start both servers before opening the page. The exercise catalog is now served by the backend, not a static frontend JSON file. Select Insert, Reverse or Sort. Write a description at the top, QuickCheck properties on the left, and FitSpec properties on the right. On narrow screens the panels stack. Existing browser storage keys for student code are retained.

Run QuickCheck to see test output only. Transfer properties into the FitSpec editor, run FitSpec for the
student-only completeness/minimality report, then click Check property coverage for feedback and hints.
The coverage button launches a separate FitSpec run with teacher properties first and student properties second.
It uses FitSpec mutant enumeration and Engine.propertiesToMap, comparing individual survival vectors directly rather than enumerating all property subsets, with fixed
1,000 mutants and 1,000 tests per property (or fewer if enumeration is exhausted). The student run settings
are independent. Coverage accepts individual equivalence or student-to-teacher implication, not reverse
implication alone or conjunction-only matches. All student properties are checked on the reference first;
only passing student properties are credited. Coverage retains the existing limit of 20 combined properties, and has a five-minute external execution limit. A failed or timed-out run does
not award coverage. Reverse-only implication is reported as apparently weaker, without coverage credit or revealing
an uncovered model title. Feedback uses low, mild or high confidence based on antecedent mutant survival rate:
low below 11% or above 88%, mild below 33% or above 66% otherwise, high in between. These are heuristic
strength labels, not probabilities. Observed equivalence and implication are not logical proofs.

Hints: one initial hint plus one per distinct passing student equivalence class that kills at least one mutant.
Each reveal consumes one shared credit. Each teacher requirement has three ordered hints. Generic titles remain
until coverage is detected. Hints persist per exercise in a new browser storage key; old QuickCheck hint credits
are reset but saved code is retained. This is formative scaffolding, not secure assessment: the browser receives
hints, and untrusted Haskell in the combined container may access the teacher module. Do not treat it as a
secure examination system. The backend does not return combined compiler output to the browser.

## Adding an exercise (teacher)

Create one JSON file in `exercises/`, for example `exercises/reverse.json`. Copy an existing file as a starting point. Its filename is the exercise ID.

- `description`: short function description.
- `signature`: concrete Haskell type signature.
- `reference`: complete Haskell source for module `Reference`.
- `model`: complete FitSpec module `Teacher (properties)` exporting `properties :: (function type) -> [Property]`.
- `hints`: keyed by descriptive internal IDs in exactly the same order as the model property list. Each value can be an object with a freely editable `title` and three strings in `steps`. Legacy arrays of three strings are also accepted (generic title).
- Optional `label`: dropdown label.

Haskell source is stored as arrays of lines for readability. Legacy JSON strings are also accepted. Escape Haskell backslashes as `\\` in JSON. Restart the backend and refresh the browser. The backend generates the catalog and templates automatically; no frontend edits are needed. Teacher source stays on the backend API side (do not distribute the full repository to students).

## FitSpec timeout

Set `timeout = 90` in the FitSpec arguments for a 90-second internal analysis limit. Use integer seconds from 0 to 300. Zero retains FitSpec's no-internal-timeout behavior, but the Docker execution is capped at 300 seconds. Positive values get up to 15 seconds of compilation/output overhead, within the same 300-second hard execution cap. At 300 seconds the external cap may interrupt FitSpec before it prints a report. Existing saved editor code is preserved.

Use concrete first-order function signatures supported by QuickCheck and FitSpec. The student FitSpec
source must use the supplied template (implicit Main or `module Main where`), with a top-level `properties`
function. Teacher properties must use the function parameter instead of importing the reference function for
property evaluation. The backend checks that the teacher property count agrees with the hint count during
coverage. Keep the hint key order aligned with the teacher list. Teachers should validate model properties
before class. No structural fingerprints or alternatives are used.

Run `node --test backend/tests/*.test.js` for JavaScript regression tests with simulated FitSpec results.
Docker integration must be tested separately. GitHub Pages alone cannot execute the app.

### Custom hint titles

Change the title without changing the order of the hint entries. Unmatched requirements are anonymous.
Restart the backend after editing exercise files.

Exercise configurations can specify `argumentNames` (one name per input argument), used in the generated
QuickCheck and FitSpec templates and FitSpec mutant display names. Insert uses `x`, `xs`, Sort and Reverse use `xs`.
Existing saved editor code is preserved; manually update its `names` field and property parameters if desired.

### Date-time exercises (experimental)

`datetime-validation.json` introduces a flat `DateTime` constructor with six integer fields (year, month, day, hour, minute, second) and a UTC Boolean. `datetime-compiler.json` introduces `DateTimeInput`, a wrapper around a string, so enumeration can prioritize meaningful valid and malformed date-time strings instead of arbitrary short strings. The compiler parses, validates and prints the canonical input, or returns `Nothing`. It does not depend on ParseLib.

Optional `referenceImports` and `prompt` fields expose constructors and domain rules in the generated templates and exercise description. Reference instances use CPP: the backend defines `QLE_FITSPEC` only for FitSpec, including combined coverage, and otherwise uses QuickCheck. Both tools use boundary-focused finite samples; QuickCheck samples the first 1000 cases and FitSpec enumerates them in singleton tiers. This is intentionally not exhaustive. Validation retains the original positive-year rule; the compiler restricts years to four digits. Ten validation model properties and five compiler model properties consume part of the existing 20-property coverage limit. No new Docker packages are required. Haskell/Docker integration still needs runtime verification.
