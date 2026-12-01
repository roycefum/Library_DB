const db = require('../helpers/database/db-connector');

// Helper function to execute database queries with promise support
const executeQuery = async (query, params = []) => {
    try {
        const [results] = await db.pool.query(query, params);
        return results;
    } catch (err) {
        throw new Error(err.message);
    }
};

exports.getAllTransactions = async (req, res) => {
    try {
        const results = await executeQuery(`
            SELECT 
                bt.transactionID,
                bt.patronID,
                p.first_name,
                p.last_name,
                bt.numberBooks,
                bt.staffID,
                s.first_name AS staff_first,
                s.last_name AS staff_last,
                bt.transactionDate,
                bt.transactionType
            FROM Book_Transactions bt
            JOIN Patrons p ON bt.patronID = p.patronID
            JOIN Staff s ON bt.staffID = s.staffID
            ORDER BY bt.transactionID ASC
        `);
        res.json(results);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.addTransaction = async (req, res) => {
    const { patronID, numberBooks, staffID, transactionDate, transactionType } = req.body;
    try {
        const result = await executeQuery(
            'INSERT INTO Book_Transactions (patronID, numberBooks, staffID, transactionDate, transactionType) VALUES (?, ?, ?, ?)',
            [patronID, numberBooks, staffID, transactionDate, transactionType]
        );
        res.json({ message: "Transaction added successfully!", transactionID: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.deleteTransaction = async (req, res) => {
    const { transactionID } = req.params;
    try {
        const result = await executeQuery('DELETE FROM Book_Transactions WHERE transactionID = ?', [transactionID]);
        if (result.affectedRows) {
            res.json({ message: "Transaction deleted successfully!" });
        } else {
            res.status(404).json({ message: "Transaction not found!" });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.updateTransaction = async (req, res) => {
    const { transactionID } = req.params;
    const { patronID, numberBooks, staffID, transactionDate } = req.body;
    try {
        const result = await executeQuery(
            `UPDATE Book_Transactions SET patronID = ?, numberBooks = ?, staffID = ?, transactionDate = ? WHERE transactionID = ?`,
            [patronID, numberBooks, staffID, transactionDate, transactionID]
        );
        if (result.affectedRows) {
            res.json({ message: "Transaction updated successfully!" });
        } else {
            res.status(404).json({ message: "Transaction not found!" });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};

exports.checkout = async (req, res) => {
    const { patronID, staffID, transactionDate, bookIDs } = req.body;

    if (!patronID || !staffID || !transactionDate || !Array.isArray(bookIDs) || bookIDs.length === 0) {
        return res.status(400).json({ message: "Missing required fields." });
    }

    const uniqueBookIDs = [...new Set(bookIDs.map(Number))];
    if (uniqueBookIDs.some(id => !Number.isInteger(id) || id <= 0)) {
        return res.status(400).json({ message: "Invalid book IDs." });
    }

    // A transaction must run on a single connection; pool.query() may use a
    // different connection for every statement.
    const conn = await db.pool.getConnection();
    try {
        await conn.beginTransaction();

        // Lock the requested book rows first so concurrent checkouts of the
        // same book are serialized.
        const [books] = await conn.query(
            'SELECT bookID FROM Books WHERE bookID IN (?) FOR UPDATE',
            [uniqueBookIDs]
        );
        if (books.length !== uniqueBookIDs.length) {
            await conn.rollback();
            return res.status(404).json({ message: "One or more books do not exist." });
        }

        const [openLoans] = await conn.query(
            // Locking read: sees the latest committed rows rather than this
            // transaction's REPEATABLE READ snapshot, so a checkout that
            // committed while we waited for the lock is detected.
            'SELECT bookID FROM Book_Transaction_Details WHERE bookID IN (?) AND returnDate IS NULL FOR SHARE',
            [uniqueBookIDs]
        );
        if (openLoans.length > 0) {
            await conn.rollback();
            return res.status(409).json({
                message: `Book ID ${openLoans[0].bookID} is already checked out.`
            });
        }

        const [setting] = await conn.query(
            "SELECT settingValue FROM Settings WHERE settingName = 'loan_period_days'"
        );
        const loanPeriod = parseInt(setting[0]?.settingValue, 10) || 14;

        const [transaction] = await conn.query(
            'INSERT INTO Book_Transactions (patronID, numberBooks, staffID, transactionDate) VALUES (?, ?, ?, ?)',
            [patronID, uniqueBookIDs.length, staffID, transactionDate]
        );
        const transactionID = transaction.insertId;

        const dueDate = new Date(transactionDate);
        dueDate.setDate(dueDate.getDate() + loanPeriod);
        const dueDateStr = dueDate.toISOString().split('T')[0];

        await conn.query(
            'INSERT INTO Book_Transaction_Details (transactionID, bookID, dueDate) VALUES ?',
            [uniqueBookIDs.map(bookID => [transactionID, bookID, dueDateStr])]
        );

        await conn.commit();
        res.json({ message: "Checkout successful!", transactionID });
    } catch (err) {
        await conn.rollback();
        console.error('Checkout failed:', err.message);
        res.status(500).json({ error: "Checkout failed." });
    } finally {
        conn.release();
    }
};

exports.getTransactionDetails = async (req, res) => {
    const { transactionID } = req.params;
    try {
        // Get transaction header with patron and staff names
        const header = await executeQuery(`
            SELECT 
                bt.transactionID,
                bt.transactionDate,
                bt.transactionType,
                bt.numberBooks,
                bt.patronID,
                p.first_name,
                p.last_name,
                bt.staffID,
                s.first_name AS staff_first,
                s.last_name AS staff_last
            FROM Book_Transactions bt
            JOIN Patrons p ON bt.patronID = p.patronID
            JOIN Staff s ON bt.staffID = s.staffID
            WHERE bt.transactionID = ?
        `, [transactionID]);

        if (header.length === 0) {
            return res.status(404).json({ message: "Transaction not found." });
        }

        // Get all books in this transaction
        const books = await executeQuery(`
            SELECT 
                btd.transactionDetailsID,
                btd.bookID,
                b.title,
                b.author,
                b.genre,
                btd.dueDate,
                btd.returnDate
            FROM Book_Transaction_Details btd
            JOIN Books b ON btd.bookID = b.bookID
            WHERE btd.transactionID = ?
        `, [transactionID]);

        res.json({
            transaction: header[0],
            books: books
        });

    } catch (err) {
        res.status(500).json({ error: err.message });
    }
};