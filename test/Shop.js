import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { network } from "hardhat";

const { ethers } = await network.create();

const PRICE = 10n ** 18n;
const DELIVERY_PERIOD = 3600n;
const CONFIRM_PERIOD = 3600n;

const State = { Paid: 0n, Confirmed: 1n, Delivered: 2n, Completed: 3n, Cancelled: 4n, Refunded: 5n };

//helpers

async function expectRevert(promise, message) {
    await assert.rejects(promise, (err) => {
        assert.ok(
            err.message.includes(message),
            `Expected "${message}", got: ${err.message}`,
        );
        return true;
    });
}

async function send(txPromise) {
    const tx = await txPromise;
    return tx.wait();
}

function findEvent(contract, receipt, eventName) {
    for (const log of receipt.logs) {
        const parsed = contract.interface.parseLog(log);
        if (parsed && parsed.name === eventName) return parsed;
    }
    return null;
}

function feeOf(receipt) {
    return receipt.gasUsed * receipt.gasPrice;
}

async function contractBalance(shop) {
    return ethers.provider.getBalance(await shop.getAddress());
}

async function increaseTime(seconds) {
    await ethers.provider.send("evm_increaseTime", [Number(seconds)]);
    await ethers.provider.send("evm_mine", []);
}

async function blockTime(receipt) {
    const block = await ethers.provider.getBlock(receipt.blockNumber);
    return BigInt(block.timestamp);
}

async function getOrder(shop, id) {
    return shop.orders(id);
}

async function deploy() {
    const [seller, buyer, courier, stranger] = await ethers.getSigners();
    const shop = await ethers.deployContract("Shop", ["Knyga", PRICE, DELIVERY_PERIOD, CONFIRM_PERIOD]);
    return { shop, seller, buyer, courier, stranger };
}

async function deployPaid() {
    const ctx = await deploy();
    await send(ctx.shop.connect(ctx.buyer).buy({ value: PRICE }));
    return { ...ctx, id: 0n };
}

async function deployConfirmed() {
    const ctx = await deployPaid();
    await send(ctx.shop.connect(ctx.seller).confirmOrder(ctx.id, ctx.courier.address));
    return ctx;
}

async function deployCompleted() {
    const ctx = await deployConfirmed();
    await send(ctx.shop.connect(ctx.courier).markDelivered(ctx.id));
    await send(ctx.shop.connect(ctx.buyer).confirmReceived(ctx.id));
    return ctx;
}

//tests


describe("Shop", () => {

    describe("Deployment", () => {
        it("sets seller, item, price and periods", async () => {
            const { shop, seller } = await deploy();

            assert.equal(await shop.seller(), seller.address);
            assert.equal(await shop.itemName(), "Knyga");
            assert.equal(await shop.price(), PRICE);
            assert.equal(await shop.deliveryPeriod(), DELIVERY_PERIOD);
            assert.equal(await shop.confirmPeriod(), CONFIRM_PERIOD);
            assert.equal(await shop.orderCount(), 0n);
        });

        it("rejects a zero price", async () => {
            await expectRevert(ethers.deployContract("Shop", ["Knyga", 0n, DELIVERY_PERIOD, CONFIRM_PERIOD]), "Price must be positive");
        });

        it("rejects zero deadline periods", async () => {
            await expectRevert(ethers.deployContract("Shop", ["Knyga", PRICE, 0n, CONFIRM_PERIOD]), "Periods must be positive");
            await expectRevert(ethers.deployContract("Shop", ["Knyga", PRICE, DELIVERY_PERIOD, 0n]), "Periods must be positive");
        });
    });

    describe("Happy path", () => {
        it("buy -> confirm -> deliver -> receive -> withdraw", async () => {
            const { shop, seller, buyer, courier } = await deploy();

            const buyReceipt = await send(shop.connect(buyer).buy({ value: PRICE }));
            const purchased = findEvent(shop, buyReceipt, "Purchased");
            assert.equal(purchased.args.orderId, 0n);
            assert.equal(purchased.args.buyer, buyer.address);
            assert.equal(purchased.args.amount, PRICE);

            assert.equal(await contractBalance(shop), PRICE);

            const confirmReceipt = await send(shop.connect(seller).confirmOrder(0n, courier.address));
            assert.equal(findEvent(shop, confirmReceipt, "OrderConfirmed").args.courier, courier.address);

            const deliverReceipt = await send(shop.connect(courier).markDelivered(0n));
            assert.ok(findEvent(shop, deliverReceipt, "Delivered"));

            const receivedReceipt = await send(shop.connect(buyer).confirmReceived(0n));
            assert.ok(findEvent(shop, receivedReceipt, "Received"));
            assert.equal((await getOrder(shop, 0n)).state, State.Completed);

            const sellerBefore = await ethers.provider.getBalance(seller.address);
            const withdrawReceipt = await send(shop.connect(seller).withdraw(0n));
            const sellerAfter = await ethers.provider.getBalance(seller.address);

            assert.equal(sellerAfter - sellerBefore + feeOf(withdrawReceipt), PRICE);
            assert.ok(findEvent(shop, withdrawReceipt, "Withdrawn"));
            assert.equal(await contractBalance(shop), 0n);
            assert.equal((await getOrder(shop, 0n)).paidOut, true);
        });
    });


    describe("Permissions", () => {
        it("seller cannot buy their own item", async () => {
            const { shop, seller } = await deploy();
            await expectRevert(shop.connect(seller).buy({ value: PRICE }), "Seller cannot buy");
        });

        it("only seller can confirm the order", async () => {
            const { shop, courier, stranger, id } = await deployPaid();
            await expectRevert(shop.connect(stranger).confirmOrder(id, courier.address), "Only seller");

            assert.equal((await getOrder(shop, id)).state, State.Paid);
        });

        it("a stranger cannot mark delivery", async () => {

            const { shop, stranger, id } = await deployConfirmed();
            await expectRevert(shop.connect(stranger).markDelivered(id), "Only courier");
            assert.equal((await getOrder(shop, id)).state, State.Confirmed);
        });

        it("only buyer can confirm receipt", async () => {
            const { shop, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await expectRevert(shop.connect(courier).confirmReceived(id), "Only buyer");
        });

        it("only seller can withdraw", async () => {
            const { shop, buyer, id } = await deployCompleted();
            await expectRevert(shop.connect(buyer).withdraw(id), "Only seller");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("only buyer can cancel", async () => {

            const { shop, stranger, id } = await deployPaid();
            await expectRevert(shop.connect(stranger).cancel(id), "Only buyer");
        });

    });

    describe("Invalid data", () => {
        it("rejects 0 ETH, 1 wei and too much", async () => {
            const { shop, buyer } = await deploy();
            for (const value of [0n, 1n, PRICE + 1n]) {
                await expectRevert(shop.connect(buyer).buy({ value }), "Wrong amount");
            }
            assert.equal(await shop.orderCount(), 0n);
            assert.equal(await contractBalance(shop), 0n);
        });

        it("rejects zero address, seller or buyer as courier", async () => {
            const { shop, seller, buyer, id } = await deployPaid();
            for (const addr of [ethers.ZeroAddress, seller.address, buyer.address]) {
                await expectRevert(shop.connect(seller).confirmOrder(id, addr), "Invalid courier");
            }
        });

        it("rejects a non-existent order id", async () => {
            const { shop, seller, buyer, courier } = await deployPaid();
            await expectRevert(shop.connect(seller).confirmOrder(99n, courier.address), "Invalid order");
            await expectRevert(shop.connect(buyer).cancel(99n), "Invalid order");
            await expectRevert(shop.connect(courier).markDelivered(99n), "Invalid order");
        });
    });

    describe("Order of actions and repeats", () => {
        it("cannot deliver before the order is confirmed", async () => {
            const { shop, courier, id } = await deployPaid();
            await expectRevert(shop.connect(courier).markDelivered(id), "Only courier");
            assert.equal((await getOrder(shop, id)).state, State.Paid);
        });

        it("cannot confirm the same order twice", async () => {
            const { shop, seller, courier, id } = await deployConfirmed();
            await expectRevert(shop.connect(seller).confirmOrder(id, courier.address), "Wrong state");
        });

        it("cannot withdraw before buyer confirms receipt", async () => {
            const { shop, seller, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await expectRevert(shop.connect(seller).withdraw(id), "Wrong state");
        });

        it("payment is not paid out twice", async () => {
            const { shop, seller, id } = await deployCompleted();
            await send(shop.connect(seller).withdraw(id));
            await expectRevert(shop.connect(seller).withdraw(id), "Already paid out");
        });
    });

    describe("Cancellation", () => {
        it("buyer cancels before confirmation and gets refunded", async () => {
            const { shop, buyer, id } = await deployPaid();

            const before = await ethers.provider.getBalance(buyer.address);
            const receipt = await send(shop.connect(buyer).cancel(id));
            const after = await ethers.provider.getBalance(buyer.address);


            const cancelled = findEvent(shop, receipt, "OrderCancelled");
            assert.equal(cancelled.args.buyer, buyer.address);
            assert.equal(cancelled.args.refund, PRICE);

            assert.equal(after - before + feeOf(receipt), PRICE);
            assert.equal((await getOrder(shop, id)).state, State.Cancelled);
            assert.equal(await contractBalance(shop), 0n);
        });

        it("cannot cancel after the seller confirmed", async () => {
            const { shop, buyer, id } = await deployConfirmed();
            await expectRevert(shop.connect(buyer).cancel(id), "Wrong state");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("cannot cancel twice", async () => {
            const { shop, buyer, id } = await deployPaid();
            await send(shop.connect(buyer).cancel(id));
            await expectRevert(shop.connect(buyer).cancel(id), "Wrong state");
        });
    });

    describe("Deadlines (extension)", () => {
        it("confirmOrder sets the delivery deadline", async () => {
            const { shop, seller, courier, id } = await deployPaid();
            const receipt = await send(shop.connect(seller).confirmOrder(id, courier.address));
            assert.equal((await getOrder(shop, id)).deliveryDeadline, (await blockTime(receipt)) + DELIVERY_PERIOD);
        });

        it("buyer cannot get a refund before the delivery deadline", async () => {
            const { shop, buyer, id } = await deployConfirmed();
            await expectRevert(shop.connect(buyer).refundAfterDeadline(id), "Delivery deadline not passed");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("buyer gets a refund after the delivery deadline", async () => {
            const { shop, buyer, id } = await deployConfirmed();
            await increaseTime(DELIVERY_PERIOD + 1n);

            const before = await ethers.provider.getBalance(buyer.address);
            const receipt = await send(shop.connect(buyer).refundAfterDeadline(id));
            const after = await ethers.provider.getBalance(buyer.address);

            assert.equal(after - before + feeOf(receipt), PRICE);
            assert.ok(findEvent(shop, receipt, "Refunded"));
            assert.equal((await getOrder(shop, id)).state, State.Refunded);
            assert.equal(await contractBalance(shop), 0n);
        });

        it("only buyer can get the refund", async () => {
            const { shop, stranger, id } = await deployConfirmed();
            await increaseTime(DELIVERY_PERIOD + 1n);
            await expectRevert(shop.connect(stranger).refundAfterDeadline(id), "Only buyer");
        });

        it("refund cannot be taken twice", async () => {
            const { shop, buyer, id } = await deployConfirmed();
            await increaseTime(DELIVERY_PERIOD + 1n);
            await send(shop.connect(buyer).refundAfterDeadline(id));
            await expectRevert(shop.connect(buyer).refundAfterDeadline(id), "Wrong state");
        });

        it("courier cannot mark delivery after the deadline", async () => {
            const { shop, courier, id } = await deployConfirmed();
            await increaseTime(DELIVERY_PERIOD + 1n);
            await expectRevert(shop.connect(courier).markDelivered(id), "Delivery deadline passed");
            assert.equal((await getOrder(shop, id)).state, State.Confirmed);
        });

        it("seller cannot complete before the confirmation deadline", async () => {
            const { shop, seller, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await expectRevert(shop.connect(seller).completeAfterTimeout(id), "Confirm deadline not passed");
            assert.equal((await getOrder(shop, id)).state, State.Delivered);
        });

        it("seller completes after the confirmation deadline and withdraws", async () => {
            const { shop, seller, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await increaseTime(CONFIRM_PERIOD + 1n);

            const receipt = await send(shop.connect(seller).completeAfterTimeout(id));
            assert.ok(findEvent(shop, receipt, "AutoCompleted"));
            assert.equal((await getOrder(shop, id)).state, State.Completed);

            await send(shop.connect(seller).withdraw(id));
            assert.equal(await contractBalance(shop), 0n);
        });

        it("only seller can complete after the timeout", async () => {
            const { shop, courier, stranger, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await increaseTime(CONFIRM_PERIOD + 1n);
            await expectRevert(shop.connect(stranger).completeAfterTimeout(id), "Only seller");
        });
    });
    describe("Multiple orders (extension)", () => {
        it("each purchase creates a new order with the next id", async () => {
            const { shop, buyer, stranger } = await deploy();

            const r0 = await send(shop.connect(buyer).buy({ value: PRICE }));
            const r1 = await send(shop.connect(stranger).buy({ value: PRICE }));

            assert.equal(findEvent(shop, r0, "Purchased").args.orderId, 0n);
            assert.equal(findEvent(shop, r1, "Purchased").args.orderId, 1n);
            assert.equal(await shop.orderCount(), 2n);

            const all = await shop.getOrders();
            assert.equal(all.length, 2);
            assert.equal(all[0].buyer, buyer.address);
            assert.equal(all[1].buyer, stranger.address);
            assert.equal(await contractBalance(shop), 2n * PRICE);
        });

        it("orders are independent: cancelling one does not change another", async () => {
            const { shop, buyer, stranger, seller, courier } = await deploy();
            await send(shop.connect(buyer).buy({ value: PRICE }));
            await send(shop.connect(stranger).buy({ value: PRICE }));
            await send(shop.connect(seller).confirmOrder(1n, courier.address));

            await send(shop.connect(buyer).cancel(0n));

            assert.equal((await getOrder(shop, 0n)).state, State.Cancelled);
            assert.equal((await getOrder(shop, 1n)).state, State.Confirmed);
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("buyer of one order cannot act on another order", async () => {
            const { shop, buyer, stranger } = await deploy();
            await send(shop.connect(buyer).buy({ value: PRICE }));
            await send(shop.connect(stranger).buy({ value: PRICE }));

            await expectRevert(shop.connect(buyer).cancel(1n), "Only buyer");
            assert.equal((await getOrder(shop, 1n)).state, State.Paid);
        });

        it("courier of one order cannot mark another order as delivered", async () => {
            const [seller, buyer, courier, stranger, courier2] = await ethers.getSigners();
            const shop = await ethers.deployContract("Shop", ["Knyga", PRICE, DELIVERY_PERIOD, CONFIRM_PERIOD]);
            await send(shop.connect(buyer).buy({ value: PRICE }));
            await send(shop.connect(stranger).buy({ value: PRICE }));
            await send(shop.connect(seller).confirmOrder(0n, courier.address));
            await send(shop.connect(seller).confirmOrder(1n, courier2.address));

            await expectRevert(shop.connect(courier).markDelivered(1n), "Only courier");
            assert.equal((await getOrder(shop, 1n)).state, State.Confirmed);
        });

        it("withdraw pays only the completed order, once", async () => {
            const { shop, seller, buyer, stranger, courier } = await deploy();
            await send(shop.connect(buyer).buy({ value: PRICE }));
            await send(shop.connect(stranger).buy({ value: PRICE }));

            await send(shop.connect(seller).confirmOrder(0n, courier.address));
            await send(shop.connect(courier).markDelivered(0n));
            await send(shop.connect(buyer).confirmReceived(0n));

            await send(shop.connect(seller).withdraw(0n));
            assert.equal(await contractBalance(shop), PRICE);
            await expectRevert(shop.connect(seller).withdraw(0n), "Already paid out");
            await expectRevert(shop.connect(seller).withdraw(1n), "Wrong state");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("deadlines are tracked per order", async () => {
            const { shop, seller, buyer, stranger, courier } = await deploy();
            await send(shop.connect(buyer).buy({ value: PRICE }));
            await send(shop.connect(stranger).buy({ value: PRICE }));

            await send(shop.connect(seller).confirmOrder(0n, courier.address));
            await increaseTime(DELIVERY_PERIOD + 1n);
            await send(shop.connect(seller).confirmOrder(1n, courier.address));

            await send(shop.connect(buyer).refundAfterDeadline(0n));
            await expectRevert(shop.connect(stranger).refundAfterDeadline(1n), "Delivery deadline not passed");
            await send(shop.connect(courier).markDelivered(1n));

            assert.equal((await getOrder(shop, 0n)).state, State.Refunded);
            assert.equal((await getOrder(shop, 1n)).state, State.Delivered);
        });
    });

    describe("Permissions (v0.3)", () => {
        it("seller cannot cancel the buyer's order", async () => {
            const { shop, seller, id } = await deployPaid();
            await expectRevert(shop.connect(seller).cancel(id), "Only buyer");
            assert.equal((await getOrder(shop, id)).state, State.Paid);
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("buyer cannot mark own order as delivered", async () => {
            const { shop, buyer, id } = await deployConfirmed();
            await expectRevert(shop.connect(buyer).markDelivered(id), "Only courier");
            assert.equal((await getOrder(shop, id)).state, State.Confirmed);
        });

        it("seller cannot mark the order as delivered instead of the courier", async () => {
            const { shop, seller, id } = await deployConfirmed();
            await expectRevert(shop.connect(seller).markDelivered(id), "Only courier");
            assert.equal((await getOrder(shop, id)).state, State.Confirmed);
        });

        it("seller cannot take the buyer's refund after the deadline", async () => {
            const { shop, seller, id } = await deployConfirmed();
            await increaseTime(DELIVERY_PERIOD + 1n);
            await expectRevert(shop.connect(seller).refundAfterDeadline(id), "Only buyer");
            assert.equal(await contractBalance(shop), PRICE);
        });

        it("seller cannot confirm receipt instead of the buyer", async () => {
            const { shop, seller, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await expectRevert(shop.connect(seller).confirmReceived(id), "Only buyer");
            assert.equal((await getOrder(shop, id)).state, State.Delivered);
        });

        it("a stranger cannot confirm receipt", async () => {
            const { shop, courier, stranger, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await expectRevert(shop.connect(stranger).confirmReceived(id), "Only buyer");
            assert.equal((await getOrder(shop, id)).state, State.Delivered);
        });

        it("buyer cannot complete the order after the timeout", async () => {
            const { shop, buyer, courier, id } = await deployConfirmed();
            await send(shop.connect(courier).markDelivered(id));
            await increaseTime(CONFIRM_PERIOD + 1n);
            await expectRevert(shop.connect(buyer).completeAfterTimeout(id), "Only seller");
            assert.equal((await getOrder(shop, id)).state, State.Delivered);
        });

        it("courier cannot withdraw the payment", async () => {
            const { shop, courier, id } = await deployCompleted();
            await expectRevert(shop.connect(courier).withdraw(id), "Only seller");
            assert.equal(await contractBalance(shop), PRICE);
            assert.equal((await getOrder(shop, id)).paidOut, false);
        });
    });

    describe("Gas optimization checks (v0.3)", () => {
        it("a new order starts empty: Paid, no courier, no deadlines, not paid out", async () => {
            const { shop, buyer, id } = await deployPaid();
            const order = await getOrder(shop, id);
            assert.equal(order.buyer, buyer.address);
            assert.equal(order.courier, ethers.ZeroAddress);
            assert.equal(order.state, State.Paid);
            assert.equal(order.paidOut, false);
            assert.equal(order.deliveryDeadline, 0n);
            assert.equal(order.confirmDeadline, 0n);
        });

        it("markDelivered stores the confirm deadline and emits the same value", async () => {
            const { shop, courier, id } = await deployConfirmed();
            const receipt = await send(shop.connect(courier).markDelivered(id));
            const expected = (await blockTime(receipt)) + CONFIRM_PERIOD;
            assert.equal((await getOrder(shop, id)).confirmDeadline, expected);
            assert.equal(findEvent(shop, receipt, "Delivered").args.confirmDeadline, expected);
        });

        it("at the exact deadline second the courier can still deliver, but the buyer cannot refund", async () => {
            const { shop, buyer, courier, id } = await deployConfirmed();
            const deadline = (await getOrder(shop, id)).deliveryDeadline;

            await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
            await expectRevert(shop.connect(buyer).refundAfterDeadline(id), "Delivery deadline not passed");

            await ethers.provider.send("evm_setNextBlockTimestamp", [Number(deadline)]);
            await send(shop.connect(courier).markDelivered(id));
            assert.equal((await getOrder(shop, id)).state, State.Delivered);
        });
    });

});






