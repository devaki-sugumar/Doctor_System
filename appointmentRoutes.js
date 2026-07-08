const express = require('express');
const router = express.Router();

console.log("APPOINTMENT ROUTES LOADED");

const Appointment = require('../models/Appointment');
const User = require('../models/User');

// BOOK APPOINTMENT
router.post('/book', async (req, res) => {
    try {
        const { patientName, doctorName, time } = req.body;

        if (!patientName || !doctorName || !time) {
            return res.status(400).json({
                error: "All fields required"
            });
        }

        const newAppointment = new Appointment({
            patientName,
            doctorName,
            time
        });

        await newAppointment.save();

        res.json({
            message: "Appointment booked successfully",
            data: newAppointment
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET ALL APPOINTMENTS
router.get('/', async (req, res) => {
    try {
        const data = await Appointment.find().sort({ createdAt: 1 });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// QUEUE SYSTEM
router.get('/queue', async (req, res) => {
    try {
        const waiting = await Appointment.find({ status: "Waiting" }).sort({ createdAt: 1 });

        const current = waiting.length > 0 ? waiting[0] : null;
        const queue = waiting.slice(1);

        res.json({ current, queue });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// NEXT PATIENT
router.put('/next', async (req, res) => {
    try {
        const current = await Appointment.findOne({ status: "Waiting" }).sort({ createdAt: 1 });

        if (!current) {
            return res.json({ message: "No patients in queue" });
        }

        current.status = "Completed";
        await current.save();

        const next = await Appointment.findOne({ status: "Waiting" }).sort({ createdAt: 1 });

        res.json({
            message: "Moved to next patient",
            completed: current,
            next
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// CLEAR DATA
router.delete('/clear', async (req, res) => {
    try {
        await Appointment.deleteMany({});
        res.json({ message: "All data cleared" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
router.get('/test', (req, res) => {
    res.send("TEST ROUTE WORKING");
});

module.exports = router;