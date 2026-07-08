const mongoose = require('mongoose');

const AppointmentSchema = new mongoose.Schema({
    patientId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    doctorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    patientName: {
        type: String,
        required: true
    },
    doctorName: {
        type: String,
        required: true
    },
    specialization: {
        type: String,
        default: ''
    },
    reasonForVisit: {
        type: String,
        default: ''
    },
    historyNotes: {
        type: String,
        default: ''
    },
    time: {
        type: String,
        required: true
    },
    date: {
        type: String,
        required: true
    },
    tokenNumber: {
        type: Number,
        default: 0
    },
    estimatedWaitMinutes: {
        type: Number,
        default: 0
    },
    status: {
        type: String,
        enum: ['Waiting', 'In Progress', 'Completed', 'Rescheduled', 'Cancelled'],
        default: 'Waiting'
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model('Appointment', AppointmentSchema);