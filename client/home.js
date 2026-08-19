// Establish WebSocket connection automatically based on current protocol (ws:// or wss://)
const wsProtocol = location.protocol === "https:" ? "wss:" : "ws:";
const ws = new WebSocket(`${wsProtocol}//${location.host}/ws`);

ws.onmessage = (event) => {
    try {
        const update = JSON.parse(event.data);
        
        // Handle full state sync (e.g., when a new person is scanned on another device)
        if (update.type === "INIT_STATE" || update.counterList) {
            if (update.counterList) {
                localStorage.setItem("counter", JSON.stringify(update.counterList));
            }
            if (update.tagIDObjects) {
                localStorage.setItem("tagIDs", JSON.stringify(update.tagIDObjects));
            }
            updateUI(update.counterList || [], update.tagIDObjects || {});
            return;
        }

        // Handle individual checkbox state sync
        const counterList = JSON.parse(localStorage.getItem("counter")) || [];
        const person = counterList.find(e => e.id === update.id);
        
        if (person) {
            person.checked = update.checked;
            localStorage.setItem("counter", JSON.stringify(counterList));
            
            const checkbox = document.querySelector(`input[data-id="${update.id}"]`);
            if (checkbox) checkbox.checked = update.checked;
        }
    } catch (err) {
        console.error("WS message parse error:", err);
    }
};

const scanbtn = document.querySelector("#scan")
const callbackUrl = new URL(location)
callbackUrl.search = "?tool=scan&tagID={TAG-ID}";
const encodedCallbackURL = encodeURIComponent(callbackUrl.toString())
scanbtn.href = "nfc://scan?callback=" + encodedCallbackURL

const url2 = new URL(location)

if (url2.searchParams.get("tool") === "scan") {
    (async () => {
        const tagID = url2.searchParams.get("tagID")?.toUpperCase();
        if (!tagID) return;

        const userData = await fetch("/api/getData", {
            method: "POST",
            body: JSON.stringify({ tagID }),
            headers: { "Content-Type": "application/json" }
        })

        const data = await userData.json()

        if (data && data.data && data.data.attendance) {
            await handlePersonData(data.data.attendance, tagID)
        }
    })()
}

async function handlePersonData(data, tagID) {
    const counterList = JSON.parse(localStorage.getItem("counter")) || []
    const counterListIds = counterList.map(e => e.id)
    
    if (!counterListIds.includes(data.id)) {
        // Default new items to unchecked
        data.checked = false; 
        counterList.push(data) 
        localStorage.setItem("counter", JSON.stringify(counterList))
    }

    const tagIDObjects = JSON.parse(localStorage.getItem("tagIDs")) || {}
    if (!tagIDObjects[data.id] && tagID) {
        tagIDObjects[data.id] = tagID
        localStorage.setItem("tagIDs", JSON.stringify(tagIDObjects))
    }

    await fetch("/api/synccontent", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({
            counterList, tagIDObjects
        })
    })
    
    updateUI(counterList, tagIDObjects)
}

function updateUI(counterList, tagIDObjects) {
    document.querySelector("#counter").innerText = counterList.length

    const poradieContainer = document.querySelector("#poradie")
    poradieContainer.innerHTML = ""
    
    const list = document.createElement("ol")
    for (const person of counterList) {
        const li = document.createElement("li")
        
        // Create synced checkbox element
        const checkbox = document.createElement("input")
        checkbox.type = "checkbox"
        checkbox.checked = person.checked || false
        checkbox.dataset.id = person.id
        
        // Listen for user clicks and broadcast change over WS
        checkbox.addEventListener("change", (e) => {
            person.checked = e.target.checked
            localStorage.setItem("counter", JSON.stringify(counterList))
            
            ws.send(JSON.stringify({
                type: "TOGGLE_CHECK",
                id: person.id,
                checked: person.checked
            }))
        })

        const personTagID = tagIDObjects[person.id] || ""
        const profileLink = `https://opencamp.lstme.sk/id/${personTagID}`
        const displayName = person.user?.display_name || "Unknown User"

        // Append checkbox and text content safely
        li.appendChild(checkbox)
        li.appendChild(document.createTextNode(` ${displayName} - `))
        
        const copyLink = document.createElement("a")
        copyLink.href = "#"
        copyLink.innerText = "Copy link"
        copyLink.onclick = (ev) => {
            ev.preventDefault();
            copyText(profileLink);
        }
        li.appendChild(copyLink)

        list.appendChild(li)
    }
    poradieContainer.appendChild(list)
}

function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => alert("Copied: " + text));
    } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        alert("Copied (fallback): " + text);
    }
}

// Initial load
const initialList = JSON.parse(localStorage.getItem("counter")) || []
const tagIDObjects = JSON.parse(localStorage.getItem("tagIDs")) || {}
updateUI(initialList, tagIDObjects)

function _deleteData() {
    localStorage.removeItem("counter")
    localStorage.removeItem("tagIDs")
    const searchless = new URL(location)
    searchless.search = ""
    location.href = searchless
}