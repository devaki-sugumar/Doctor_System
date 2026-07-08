
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const nodemailer = require('nodemailer');

const User = require('./models/User');
const Appointment = require('./models/Appointment');

const app = express();
app.use(cors());
app.use(express.json());

const MONGO_URI = "mongodb://fathimahasna2317_db_user:9Q8eKqrtCQSrSwJI@ac-1jtxuoi-shard-00-00.vucoqos.mongodb.net:27017,ac-1jtxuoi-shard-00-01.vucoqos.mongodb.net:27017,ac-1jtxuoi-shard-00-02.vucoqos.mongodb.net:27017/doctorDB?ssl=true&replicaSet=atlas-t6lhrb-shard-0&authSource=admin&retryWrites=true&w=majority";

const SENDER_EMAIL = 'fathimahasna2317@gmail.com';
const SENDER_APP_PASSWORD = 'bqcfzrynzombdhfr';

const SPECIALIZATIONS = [
    'Cardiology',
    'Dermatology',
    'ENT',
    'Neurology',
    'Orthopedics',
    'Pediatrics',
    'General Medicine',
    'Gynecology',
    'Ophthalmology',
    'Psychiatry',
    'Dentistry',
    'Urology'
];

mongoose.connect(MONGO_URI)
    .then(() => console.log('MongoDB Connected'))
    .catch(err => console.log(err));

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: SENDER_EMAIL,
        pass: SENDER_APP_PASSWORD
    }
});

async function sendEmail(to, subject, text) {
    if (!to) return;
    await transporter.sendMail({
        from: SENDER_EMAIL,
        to,
        subject,
        text
    });
}

function getTodayDate() {
    return new Date().toISOString().split('T')[0];
}

function getDayName(dateString) {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date(dateString).getDay()];
}

function formatTimeToAMPM(time24) {
    if (!time24 || !time24.includes(':')) return time24;
    const [hourStr, minute] = time24.split(':');
    let hour = parseInt(hourStr, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12 || 12;
    return `${hour}:${minute} ${ampm}`;
}

function toMinutes(time24) {
    const [h, m] = time24.split(':').map(Number);
    return h * 60 + m;
}

function minutesToAmPm(total) {
    const h24 = Math.floor(total / 60);
    const m = total % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

function buildSlots(from24, to24, speed) {
    const start = toMinutes(from24);
    const end = toMinutes(to24);
    const slots = [];

    for (let t = start; t + speed <= end; t += speed) {
        slots.push(minutesToAmPm(t));
    }

    return slots;
}

function findDoctorAvailabilityForDate(doctor, date) {
    const day = getDayName(date).toLowerCase();

    let availability = doctor.availability.find(
        item => item.day.toLowerCase() === day
    );

    if (!availability) {
        availability = doctor.availability.find(
            item => item.day.toLowerCase() === 'all days'
        );
    }

    return availability;
}

async function autoCompleteOldAppointments() {
    const today = getTodayDate();

    await Appointment.updateMany(
        {
            date: { $lt: today },
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        },
        { $set: { status: 'Completed' } }
    );
}

async function getSuggestedDoctors(date, time, specialization, excludeDoctorId = null) {
    const doctors = await User.find({
        role: 'doctor',
        specialization: { $in: [specialization] }
    }).sort({ name: 1 });

    const suggestions = [];

    for (const doctor of doctors) {
        if (excludeDoctorId && String(doctor._id) === String(excludeDoctorId)) continue;

        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);
        if (!dayAvailability) continue;
        if (!dayAvailability.slots.includes(time)) continue;

        const clash = await Appointment.findOne({
            doctorId: doctor._id,
            date,
            time,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        if (!clash) {
            suggestions.push({
                doctorId: doctor._id,
                doctorName: doctor.name,
                specializations: doctor.specialization,
                time
            });
        }
    }

    return suggestions;
}

async function autoRescheduleUnavailableAppointments(doctorId) {
    const today = getTodayDate();

    const appointments = await Appointment.find({
        doctorId,
        date: { $gte: today },
        status: { $in: ['Waiting', 'Rescheduled'] }
    });

    for (const appItem of appointments) {
        const doctor = await User.findById(doctorId);
        if (!doctor) continue;

        const dayAvailability = findDoctorAvailabilityForDate(doctor, appItem.date);
        let doctorAvailable = false;

        if (dayAvailability && dayAvailability.slots.includes(appItem.time)) {
            doctorAvailable = true;
        }

        if (!doctorAvailable) {
            const patient = await User.findById(appItem.patientId);

            const suggestions = await getSuggestedDoctors(
                appItem.date,
                appItem.time,
                appItem.specialization,
                doctorId
            );

            if (suggestions.length > 0) {
                const newDoc = suggestions[0];

                appItem.doctorId = newDoc.doctorId;
                appItem.doctorName = newDoc.doctorName;
                appItem.status = 'Rescheduled';
                await appItem.save();

                if (patient?.email) {
                    try {
                        await sendEmail(
                            patient.email,
                            'Appointment Rescheduled',
                            `Hello ${appItem.patientName},

Your previous doctor is unavailable.

New Doctor: ${newDoc.doctorName}
Date: ${appItem.date}
Time: ${appItem.time}

Please visit the hospital on time.`
                        );
                    } catch (err) {
                        console.log('Auto reschedule mail failed:', err.message);
                    }
                }
            }
        }
    }
}

/* BASIC */

app.get('/', (req, res) => {
    res.send('Server Running');
});

app.get('/test-email', async (req, res) => {
    try {
        await sendEmail(SENDER_EMAIL, 'Test Email', 'Email is working successfully.');
        res.send('Email sent successfully');
    } catch (err) {
        console.log(err);
        res.status(500).send('Error sending email: ' + err.message);
    }
});

app.delete('/reset', async (req, res) => {
    try {
        await Appointment.deleteMany({});
        await User.deleteMany({});
        res.json({ message: 'All users and appointments deleted' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* LOOKUPS */

app.get('/auth/specializations', (req, res) => {
    res.json(SPECIALIZATIONS);
});

app.get('/auth/doctors', async (req, res) => {
    try {
        const { specialization } = req.query;
        const query = { role: 'doctor' };

        if (specialization) {
            query.specialization = { $in: [specialization] };
        }

        const doctors = await User.find(query).sort({ name: 1 });
        res.json(doctors);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* AUTH */

app.post('/auth/register', async (req, res) => {
    try {
        const {
            name,
            email,
            password,
            role,
            specialization,
            consultationSpeed,
            dob,
            age,
            gender
        } = req.body;

        if (!name || !email || !password || !role) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        const existingUser = await User.findOne({ email: String(email).toLowerCase() });
        if (existingUser) {
            return res.status(400).json({ error: 'Email already registered' });
        }

        const user = new User({
            name,
            email: String(email).toLowerCase(),
            password,
            role,
            dob: dob || '',
            age: Number(age || 0),
            gender: gender || '',
            specialization: role === 'doctor'
                ? (Array.isArray(specialization) ? specialization : (specialization ? [specialization] : []))
                : [],
            consultationSpeed: role === 'doctor' ? Number(consultationSpeed || 10) : 10
        });

        await user.save();

        try {
            await sendEmail(
                user.email,
                'Registration Successful',
                `Hello ${user.name},

Your ${user.role} account has been created successfully.

DOB: ${user.dob || 'Not provided'}
Age: ${user.age || 'Not provided'}
Gender: ${user.gender || 'Not provided'}

You can now log in and use the system.

Thank you.`
            );
        } catch (mailErr) {
            console.log('Registration mail failed:', mailErr.message);
        }

        res.json({
            message: 'User registered successfully',
            data: user
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await User.findOne({
            email: String(email).toLowerCase(),
            password
        });

        if (!user) {
            return res.status(401).json({ error: 'Invalid email or password' });
        }

        res.json({
            message: 'Login successful',
            data: user
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* DOCTOR AVAILABILITY */

app.get('/appointments/doctor/availability/:id', async (req, res) => {
    try {
        const doctor = await User.findById(req.params.id);

        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        res.json({
            doctorId: doctor._id,
            doctorName: doctor.name,
            specialization: doctor.specialization,
            consultationSpeed: doctor.consultationSpeed,
            availability: doctor.availability
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/doctor/slots/:id', async (req, res) => {
    try {
        const { date } = req.query;

        if (!date) {
            return res.status(400).json({ error: 'date is required' });
        }

        const doctor = await User.findById(req.params.id);
        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);

        if (!dayAvailability) {
            return res.json({
                doctorName: doctor.name,
                date,
                slots: []
            });
        }

        const booked = await Appointment.find({
            doctorId: doctor._id,
            date,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        const bookedTimes = booked.map(item => item.time);
        const freeSlots = dayAvailability.slots.filter(slot => !bookedTimes.includes(slot));

        res.json({
            doctorName: doctor.name,
            date,
            slots: freeSlots
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/appointments/doctor/availability/:id', async (req, res) => {
    try {
        const doctor = await User.findById(req.params.id);

        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const { day, from, to, consultationSpeed } = req.body;

        if (!day || !from || !to) {
            return res.status(400).json({ error: 'day, from and to are required' });
        }

        const speed = Number(consultationSpeed || doctor.consultationSpeed || 10);
        const slots = buildSlots(from, to, speed);

        doctor.consultationSpeed = speed;
        doctor.availability.push({ day, from, to, slots });
        await doctor.save();

        try {
            await autoRescheduleUnavailableAppointments(req.params.id);
        } catch (err) {
            console.log('Auto reschedule check failed:', err.message);
        }

        if (doctor.email) {
            try {
                await sendEmail(
                    doctor.email,
                    'Availability Updated',
                    `Hello Dr. ${doctor.name},

Your availability has been updated.

Day: ${day}
From: ${from}
To: ${to}
Consultation Speed: ${speed} minutes`
                );
            } catch (mailErr) {
                console.log('Doctor availability email failed:', mailErr.message);
            }
        }

        res.json({
            message: 'Availability added successfully',
            data: doctor
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/appointments/doctor/availability/:id/:day', async (req, res) => {
    try {
        const doctor = await User.findById(req.params.id);

        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        doctor.availability = doctor.availability.filter(
            item => item.day.toLowerCase() !== req.params.day.toLowerCase()
        );

        await doctor.save();

        try {
            await autoRescheduleUnavailableAppointments(req.params.id);
        } catch (err) {
            console.log('Auto reschedule check failed:', err.message);
        }

        res.json({
            message: 'Availability removed successfully',
            data: doctor
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/appointments/doctor/block-date/:id', async (req, res) => {
    try {
        const { date } = req.body;

        if (!date) {
            return res.status(400).json({ error: 'date is required' });
        }

        const doctor = await User.findById(req.params.id);
        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const appointments = await Appointment.find({
            doctorId: doctor._id,
            date,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        for (const appItem of appointments) {
            const patient = await User.findById(appItem.patientId);

            const suggestions = await getSuggestedDoctors(
                appItem.date,
                appItem.time,
                appItem.specialization,
                doctor._id
            );

            if (suggestions.length > 0) {
                const newDoc = suggestions[0];

                appItem.doctorId = newDoc.doctorId;
                appItem.doctorName = newDoc.doctorName;
                appItem.status = 'Rescheduled';
                await appItem.save();

                if (patient?.email) {
                    try {
                        await sendEmail(
                            patient.email,
                            'Appointment Rescheduled',
                            `Hello ${appItem.patientName},

Doctor is unavailable on ${date}.

New Doctor: ${newDoc.doctorName}
Date: ${appItem.date}
Time: ${appItem.time}

Please visit hospital on time.`
                        );
                    } catch (err) {
                        console.log('Block-date reschedule mail failed:', err.message);
                    }
                }
            } else {
                appItem.status = 'Cancelled';
                await appItem.save();

                if (patient?.email) {
                    try {
                        await sendEmail(
                            patient.email,
                            'Appointment Cancelled',
                            `Hello ${appItem.patientName},

Doctor is unavailable on ${date}.

Your appointment on ${appItem.date} at ${appItem.time} has been cancelled.
Please book another slot.`
                        );
                    } catch (err) {
                        console.log('Block-date cancel mail failed:', err.message);
                    }
                }
            }
        }

        res.json({
            message: `Doctor blocked ${date}. Related appointments updated.`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/doctor/history-search/:doctorId', async (req, res) => {
    try {
        const { name } = req.query;

        if (!name) {
            return res.status(400).json({ error: 'patient name is required' });
        }

        await autoCompleteOldAppointments();

        const doctor = await User.findById(req.params.doctorId);
        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const records = await Appointment.find({
            doctorId: doctor._id,
            patientName: { $regex: name, $options: 'i' }
        }).sort({ date: -1, tokenNumber: -1 });

        res.json(records);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/appointments/check-availability', async (req, res) => {
    try {
        const { doctorId, date, time, specialization } = req.body;

        if (!doctorId || !date || !time) {
            return res.status(400).json({ error: 'doctorId, date and time are required' });
        }

        if (date < getTodayDate()) {
            return res.status(400).json({ error: 'Past date is not allowed' });
        }

        const doctor = await User.findById(doctorId);
        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const selectedTime = formatTimeToAMPM(time);
        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);

        if (!dayAvailability) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, specialization, doctorId);
            return res.json({
                available: false,
                reason: `${doctor.name} is not available on this date`,
                suggestions
            });
        }

        if (!dayAvailability.slots.includes(selectedTime)) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, specialization, doctorId);
            return res.json({
                available: false,
                reason: `${doctor.name} is not available at ${selectedTime}`,
                doctorDetails: {
                    doctorName: doctor.name,
                    specialization: doctor.specialization,
                    from: dayAvailability.from,
                    to: dayAvailability.to,
                    slots: dayAvailability.slots
                },
                suggestions
            });
        }

        const clash = await Appointment.findOne({
            doctorId,
            date,
            time: selectedTime,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        if (clash) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, specialization, doctorId);
            return res.json({
                available: false,
                reason: 'Selected slot is already booked',
                doctorDetails: {
                    doctorName: doctor.name,
                    specialization: doctor.specialization,
                    from: dayAvailability.from,
                    to: dayAvailability.to,
                    slots: dayAvailability.slots
                },
                suggestions
            });
        }

        res.json({
            available: true,
            doctorDetails: {
                doctorId: doctor._id,
                doctorName: doctor.name,
                specialization: doctor.specialization,
                consultationSpeed: doctor.consultationSpeed,
                from: dayAvailability.from,
                to: dayAvailability.to,
                slots: dayAvailability.slots
            },
            selectedTime
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

/* APPOINTMENTS */

app.post('/appointments/book', async (req, res) => {
    try {
        const {
            patientId,
            doctorId,
            patientName,
            doctorName,
            specialization,
            reasonForVisit,
            date,
            time
        } = req.body;

        if (!patientId || !doctorId || !patientName || !doctorName || !specialization || !reasonForVisit || !date || !time) {
            return res.status(400).json({ error: 'All fields are required' });
        }

        if (date < getTodayDate()) {
            return res.status(400).json({ error: 'Past date is not allowed' });
        }

        const selectedTime = formatTimeToAMPM(time);
        const doctor = await User.findById(doctorId);

        if (!doctor || doctor.role !== 'doctor') {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);

        if (!dayAvailability || !dayAvailability.slots.includes(selectedTime)) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, specialization, doctorId);
            return res.status(400).json({
                error: 'Selected doctor is unavailable',
                suggestions
            });
        }

        const clash = await Appointment.findOne({
            doctorId,
            date,
            time: selectedTime,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        if (clash) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, specialization, doctorId);
            return res.status(400).json({
                error: 'Selected slot is already booked',
                suggestions
            });
        }

        const count = await Appointment.countDocuments({ doctorId, date });
        const estimatedWaitMinutes = count * (doctor.consultationSpeed || 10);

        const appointment = new Appointment({
            patientId,
            doctorId,
            patientName,
            doctorName,
            specialization,
            reasonForVisit,
            date,
            time: selectedTime,
            tokenNumber: count + 1,
            estimatedWaitMinutes
        });

        await appointment.save();

        const patient = await User.findById(patientId);
        if (patient?.email) {
            try {
                await sendEmail(
                    patient.email,
                    'Appointment Booked',
                    `Hello ${patientName},

Appointment Confirmed

Doctor: ${doctorName}
Specialization: ${specialization}
Date: ${date}
Time: ${selectedTime}

There are ${count} patient(s) before you.`
                );
            } catch (mailErr) {
                console.log('Queue mail failed:', mailErr.message);
            }
        }

        res.json({
            message: 'Appointment booked successfully',
            data: appointment
        });
    } catch (err) {
        console.log(err);
        res.status(500).json({ error: err.message });
    }
});

app.post('/appointments/revisit/:id', async (req, res) => {
    try {
        const { date, time } = req.body;

        if (!date || !time) {
            return res.status(400).json({ error: 'Date and time are required' });
        }

        if (date < getTodayDate()) {
            return res.status(400).json({ error: 'Past date is not allowed' });
        }

        const oldApp = await Appointment.findById(req.params.id);
        if (!oldApp) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        const doctor = await User.findById(oldApp.doctorId);
        const patient = await User.findById(oldApp.patientId);

        if (!doctor || !patient) {
            return res.status(404).json({ error: 'Doctor or patient not found' });
        }

        const selectedTime = formatTimeToAMPM(time);
        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);

        if (!dayAvailability || !dayAvailability.slots.includes(selectedTime)) {
            return res.status(400).json({ error: 'Doctor is not available in this revisit slot' });
        }

        const clash = await Appointment.findOne({
            doctorId: doctor._id,
            date,
            time: selectedTime,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        if (clash) {
            return res.status(400).json({ error: 'Selected revisit slot is already booked' });
        }

        const count = await Appointment.countDocuments({
            doctorId: doctor._id,
            date
        });

        const newAppointment = new Appointment({
            patientId: patient._id,
            doctorId: doctor._id,
            patientName: patient.name,
            doctorName: doctor.name,
            specialization: oldApp.specialization,
            reasonForVisit: 'Revisit',
            date,
            time: selectedTime,
            tokenNumber: count + 1,
            estimatedWaitMinutes: count * (doctor.consultationSpeed || 10)
        });

        await newAppointment.save();

        if (patient?.email) {
            try {
                await sendEmail(
                    patient.email,
                    'Revisit Scheduled',
                    `Hello ${patient.name},

Doctor has scheduled a revisit.

Date: ${date}
Time: ${selectedTime}

Please attend the hospital.`
                );
            } catch (mailErr) {
                console.log('Revisit mail failed:', mailErr.message);
            }
        }

        res.json({
            message: 'Revisit scheduled successfully',
            data: newAppointment
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments', async (req, res) => {
    try {
        await autoCompleteOldAppointments();
        const data = await Appointment.find().sort({ date: 1, tokenNumber: 1 });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/queue', async (req, res) => {
    try {
        await autoCompleteOldAppointments();

        const active = await Appointment.find({
            date: getTodayDate(),
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        }).sort({ tokenNumber: 1 });

        let current = active[0] || null;

        if (current && current.status !== 'In Progress') {
            current.status = 'In Progress';
            await current.save();
        }

        const queue = active.slice(1);
        const completed = await Appointment.find({
            date: getTodayDate(),
            status: 'Completed'
        }).sort({ tokenNumber: 1 });

        const cancelled = await Appointment.find({
            date: getTodayDate(),
            status: 'Cancelled'
        }).sort({ tokenNumber: 1 });

        res.json({ current, queue, completed, cancelled });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/appointments/next', async (req, res) => {
    try {
        await autoCompleteOldAppointments();

        const current = await Appointment.findOne({
            date: getTodayDate(),
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        }).sort({ tokenNumber: 1 });

        if (!current) {
            return res.json({ message: 'No patients in queue for today' });
        }

        current.status = 'Completed';
        await current.save();

        const next = await Appointment.findOne({
            date: getTodayDate(),
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        }).sort({ tokenNumber: 1 });

        if (next) {
            next.status = 'In Progress';
            await next.save();

            const nextPatient = await User.findById(next.patientId);
            if (nextPatient?.email) {
                try {
                    await sendEmail(
                        nextPatient.email,
                        'Your Turn Now',
                        `Hello ${next.patientName},

It is your turn now.

Doctor: ${next.doctorName}
Date: ${next.date}
Time: ${next.time}

Please go to the doctor now.`
                    );
                } catch (mailErr) {
                    console.log('Your turn mail failed:', mailErr.message);
                }
            }
        }

        res.json({
            message: 'Moved to next patient',
            completed: current,
            next
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/patient/:id', async (req, res) => {
    try {
        await autoCompleteOldAppointments();
        const data = await Appointment.find({ patientId: req.params.id }).sort({ date: 1, tokenNumber: 1 });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/doctor/:id', async (req, res) => {
    try {
        await autoCompleteOldAppointments();
        const data = await Appointment.find({ doctorId: req.params.id }).sort({ date: 1, tokenNumber: 1 });
        res.json(data);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/appointments/reschedule/:id', async (req, res) => {
    try {
        const { date, time } = req.body;

        if (date < getTodayDate()) {
            return res.status(400).json({ error: 'Past date is not allowed' });
        }

        const selectedTime = formatTimeToAMPM(time);
        const appointment = await Appointment.findById(req.params.id);

        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        const doctor = await User.findById(appointment.doctorId);
        if (!doctor) {
            return res.status(404).json({ error: 'Doctor not found' });
        }

        const dayAvailability = findDoctorAvailabilityForDate(doctor, date);

        if (!dayAvailability || !dayAvailability.slots.includes(selectedTime)) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, appointment.specialization, appointment.doctorId);
            return res.status(400).json({
                error: 'Doctor is unavailable at selected new time',
                suggestions
            });
        }

        const clash = await Appointment.findOne({
            _id: { $ne: appointment._id },
            doctorId: appointment.doctorId,
            date,
            time: selectedTime,
            status: { $in: ['Waiting', 'In Progress', 'Rescheduled'] }
        });

        if (clash) {
            const suggestions = await getSuggestedDoctors(date, selectedTime, appointment.specialization, appointment.doctorId);
            return res.status(400).json({
                error: 'Selected slot is already booked',
                suggestions
            });
        }

        appointment.date = date;
        appointment.time = selectedTime;
        appointment.status = 'Rescheduled';
        await appointment.save();

        const patient = appointment.patientId ? await User.findById(appointment.patientId) : null;
        if (patient?.email) {
            try {
                await sendEmail(
                    patient.email,
                    'Appointment Rescheduled',
                    `Hello ${appointment.patientName},

Your appointment with ${appointment.doctorName} has been rescheduled.

Date: ${appointment.date}
Time: ${appointment.time}
Token Number: ${appointment.tokenNumber}`
                );
            } catch (mailErr) {
                console.log('Patient reschedule email failed:', mailErr.message);
            }
        }

        res.json({
            message: 'Appointment rescheduled successfully',
            data: appointment
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/appointments/cancel/:id', async (req, res) => {
    try {
        const appointment = await Appointment.findById(req.params.id);

        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        appointment.status = 'Cancelled';
        await appointment.save();

        const patient = appointment.patientId ? await User.findById(appointment.patientId) : null;
        if (patient?.email) {
            try {
                await sendEmail(
                    patient.email,
                    'Appointment Cancelled',
                    `Hello ${appointment.patientName},

Your appointment with ${appointment.doctorName} on ${appointment.date} at ${appointment.time} has been cancelled.`
                );
            } catch (mailErr) {
                console.log('Patient cancel email failed:', mailErr.message);
            }
        }

        res.json({
            message: 'Appointment cancelled successfully',
            data: appointment
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/appointments/history/:id', async (req, res) => {
    try {
        const { historyNotes } = req.body;

        const appointment = await Appointment.findById(req.params.id);
        if (!appointment) {
            return res.status(404).json({ error: 'Appointment not found' });
        }

        appointment.historyNotes = historyNotes || '';
        await appointment.save();

        res.json({
            message: 'Patient history saved',
            data: appointment
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/appointments/stats', async (req, res) => {
    try {
        await autoCompleteOldAppointments();

        const today = getTodayDate();

        const total = await Appointment.countDocuments({ date: today });
        const waiting = await Appointment.countDocuments({ date: today, status: 'Waiting' });
        const inProgress = await Appointment.countDocuments({ date: today, status: 'In Progress' });
        const completed = await Appointment.countDocuments({ date: today, status: 'Completed' });
        const cancelled = await Appointment.countDocuments({ date: today, status: 'Cancelled' });

        res.json({ total, waiting, inProgress, completed, cancelled });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/appointments/clear', async (req, res) => {
    try {
        await Appointment.deleteMany({});
        res.json({ message: 'All appointments cleared' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.listen(3000, () => {
    console.log('Server running on port 3000');
});