
const mongoose = require('mongoose');

const AvailabilitySchema = new mongoose.Schema({
    day: {
        type: String,
        required: true
    },
    from: {
        type: String,
        required: true
    },
    to: {
        type: String,
        required: true
    },
    slots: {
        type: [String],
        default: []
    }
}, { _id: false });

const UserSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        lowercase: true
    },
    password: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ['patient', 'doctor', 'admin'],
        required: true
    },
    dob: {
        type: String,
        default: ''
    },
    age: {
        type: Number,
        default: 0
    },
    gender: {
        type: String,
        enum: ['Male', 'Female', 'Other', ''],
        default: ''
    },
    specialization: {
        type: [String],
        default: []
    },
    consultationSpeed: {
        type: Number,
        default: 10
    },
    availability: {
        type: [AvailabilitySchema],
        default: []
    }
});

module.exports = mongoose.model('User', UserSchema);