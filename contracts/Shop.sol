// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract Shop {
    enum State {
        Created,
        Paid,
        Confirmed,
        Delivered,
        Completed,
        Cancelled,
        Refunded
    }

    address public immutable seller;
    uint256 public immutable price;

    string public itemName;
    address public buyer;
    address public courier;
    State public state;
    bool public paidOut;

    uint256 public immutable deliveryPeriod;
    uint256 public immutable confirmPeriod;
    uint256 public deliveryDeadline;
    uint256 public confirmDeadline;

    event Purchased(address indexed buyer, uint256 amount);
    event OrderCancelled(address indexed buyer, uint256 refund);
    event OrderConfirmed(address indexed courier, uint256 deliveryDeadline);
    event Delivered(address indexed courier, uint256 confirmDeadline);
    event Received(address indexed buyer);
    event Withdrawn(address indexed seller, uint256 amount);

    event Refunded(address indexed buyer, uint256 amount);
    event AutoCompleted(address indexed seller);

    modifier onlySeller() {
        require(msg.sender == seller, "Only seller");
        _;
    }

    modifier onlyBuyer() {
        require(msg.sender == buyer, "Only buyer");
        _;
    }

    modifier onlyCourier() {
        require(msg.sender == courier, "Only courier");
        _;
    }

    modifier inState(State expected) {
        require(state == expected, "Wrong state");
        _;
    }

    constructor(
        string memory _itemName,
        uint256 _price,
        uint256 _deliveryPeriod,
        uint256 _confirmPeriod
    ) {
        require(_price > 0, "Price must be positive");
        require(
            _deliveryPeriod > 0 && _confirmPeriod > 0,
            "Periods must be positive"
        );

        seller = msg.sender;
        itemName = _itemName;
        price = _price;
        deliveryPeriod = _deliveryPeriod;
        confirmPeriod = _confirmPeriod;
        //state numatytoji reiksme Created
    }

    function buy() external payable inState(State.Created) {
        require(msg.sender != seller, "Seller cannot buy");

        require(msg.value == price, "Wrong amount");

        buyer = msg.sender;
        state = State.Paid;
        emit Purchased(msg.sender, msg.value);
    }

    function cancel() external onlyBuyer inState(State.Paid) {
        state = State.Cancelled;

        (bool ok, ) = buyer.call{value: price}("");
        require(ok, "Transfer failed");

        emit OrderCancelled(buyer, price);
    }

    function confirmOrder(
        address _courier
    ) external onlySeller inState(State.Paid) {
        require(
            _courier != address(0) && _courier != seller && _courier != buyer,
            "Invalid courier"
        );
        courier = _courier;
        state = State.Confirmed;
        deliveryDeadline = block.timestamp + deliveryPeriod;
        emit OrderConfirmed(_courier, deliveryDeadline);
    }

    function markDelivered() external onlyCourier inState(State.Confirmed) {
        require(
            block.timestamp <= deliveryDeadline,
            "Delivery deadline passed."
        );

        state = State.Delivered;
        confirmDeadline = block.timestamp + confirmPeriod;
        emit Delivered(msg.sender, confirmDeadline);
    }

    function refundAfterDeadline() external onlyBuyer inState(State.Confirmed) {
        require(
            block.timestamp > deliveryDeadline,
            "Delivery deadline not passed."
        );

        state = State.Refunded;
        (bool ok, ) = buyer.call{value: price}("");
        require(ok, "Transfer failed");

        emit Refunded(buyer, price);
    }

    function confirmReceived() external onlyBuyer inState(State.Delivered) {
        state = State.Completed;
        emit Received(msg.sender);
    }

    function completeAfterTimeout()
        external
        onlySeller
        inState(State.Delivered)
    {
        require(
            block.timestamp > confirmDeadline,
            "Confirm deadline not passed"
        );

        state = State.Completed;
        emit AutoCompleted(msg.sender);
    }

    function withdraw() external onlySeller inState(State.Completed) {
        require(!paidOut, "Already paid out");
        paidOut = true;

        (bool ok, ) = seller.call{value: price}("");
        require(ok, "Transfer failed");

        emit Withdrawn(seller, price);
    }
}
