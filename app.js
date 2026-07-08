const API = "http://localhost:3000/appointments";

// BOOK APPOINTMENT
function book() {
    const patientName = document.getElementById("patient").value;
    const doctorName = document.getElementById("doctor").value;
    const time = document.getElementById("time").value;

    fetch(API + "/book", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify({ patientName, doctorName, time })
    })
    .then(res => res.json())
    .then(data => {
        alert(data.message);
        loadQueue();
    })
    .catch(err => console.log(err));
}

// LOAD QUEUE
function loadQueue() {
    fetch(API + "/queue")
    .then(res => res.json())
    .then(data => {

        document.getElementById("current").innerText =
            data.current
                ? `${data.current.patientName} (${data.current.time})`
                : "No Current Patient";

        document.getElementById("queue").innerText =
            data.queue.length > 0
                ? data.queue.map(p => `${p.patientName} (${p.time})`).join("\n")
                : "Queue Empty";

    })
    .catch(err => console.log(err));
}

// NEXT PATIENT
function nextPatient() {
    fetch(API + "/next", {
        method: "PUT"
    })
    .then(res => res.json())
    .then(data => {
        alert(data.message);
        loadQueue();
    })
    .catch(err => console.log(err));
}

// AUTO LOAD
loadQueue();